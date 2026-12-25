
document.addEventListener("DOMContentLoaded", () => {
    const DB = "OurLittleMemoriesDB";
    const STORE = "memories";

    let db;
    let memories = [];
    let photoData = null;
    let editingId = null;
    let activeId = null;

    const $ = id => document.getElementById(id);
    const editor = $("editor");
    const viewer = $("viewer");
    const form = $("memory-form");
    const upload = $("upload");

    // Open the database
    function openDB() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(DB, 1);

            request.onupgradeneeded = () => {
                const database = request.result;

                if (!database.objectStoreNames.contains(STORE)) {
                    database.createObjectStore(STORE, {
                        keyPath: "id",
                        autoIncrement: true
                    });
                }
            };

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    // Read all memories
    function getAllMemories() {
        return new Promise((resolve, reject) => {
            const transaction = db.transaction(STORE, "readonly");
            const request = transaction.objectStore(STORE).getAll();

            request.onsuccess = () => resolve(request.result || []);
            request.onerror = () => reject(request.error);
        });
    }

    // Save a memory and wait until the transaction finishes
    function saveMemory(memory) {
        return new Promise((resolve, reject) => {
            const transaction = db.transaction(STORE, "readwrite");
            const store = transaction.objectStore(STORE);

            let request;

            if (memory.id !== undefined && memory.id !== null) {
                request = store.put(memory);
            } else {
                request = store.add(memory);
            }

            let savedId;

            request.onsuccess = () => {
                savedId = request.result;
            };

            transaction.oncomplete = () => resolve(savedId);
            transaction.onerror = () => reject(transaction.error);
            transaction.onabort = () => reject(
                transaction.error || new Error("Storage transaction aborted")
            );
        });
    }

    // Delete a memory
    function deleteMemory(id) {
        return new Promise((resolve, reject) => {
            const transaction = db.transaction(STORE, "readwrite");
            const request = transaction.objectStore(STORE).delete(id);

            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error);
            transaction.onabort = () => reject(transaction.error);
        });
    }

    // Compress images before storing them
    function compressImage(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();

            reader.onload = () => {
                const image = new Image();

                image.onload = () => {
                    const maxSize = 1400;
                    let width = image.width;
                    let height = image.height;

                    if (width > maxSize || height > maxSize) {
                        const ratio = Math.min(
                            maxSize / width,
                            maxSize / height
                        );

                        width = Math.round(width * ratio);
                        height = Math.round(height * ratio);
                    }

                    const canvas = document.createElement("canvas");
                    canvas.width = width;
                    canvas.height = height;

                    const context = canvas.getContext("2d");

                    context.fillStyle = "#171220";
                    context.fillRect(0, 0, width, height);
                    context.drawImage(image, 0, 0, width, height);

                    resolve(canvas.toDataURL("image/jpeg", 0.78));
                };

                image.onerror = () => reject(
                    new Error("Could not process this image.")
                );

                image.src = reader.result;
            };

            reader.onerror = () => reject(
                new Error("Could not read this image.")
            );

            reader.readAsDataURL(file);
        });
    }

    function escapeHTML(value = "") {
        return String(value).replace(/[&<>"']/g, char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[char]);
    }

    function formatDate(date) {
        if (!date) return "";

        return new Intl.DateTimeFormat("en", {
            day: "numeric",
            month: "long",
            year: "numeric"
        }).format(new Date(date + "T12:00:00"));
    }

    // Render the album
    function render() {
        const query = $("search").value.trim().toLowerCase();

        const filtered = [...memories]
            .filter(memory =>
                (
                    memory.title + " " +
                    (memory.note || "") + " " +
                    memory.date
                ).toLowerCase().includes(query)
            )
            .sort((a, b) => b.date.localeCompare(a.date));

        $("count").textContent =
            memories.length + " " +
            (memories.length === 1 ? "memory" : "memories") +
            " saved";

        $("grid").innerHTML = "";

        filtered.forEach(memory => {
            const card = document.createElement("article");
            card.className = "card";

            card.innerHTML = `
                <div class="photo-wrap">
                    ${
                        memory.photo
                            ? `<img class="photo"
                                src="${memory.photo}"
                                alt="${escapeHTML(memory.title)}">`
                            : `<div class="placeholder">♡</div>`
                    }
                    <button class="open" type="button">Open ↗</button>
                </div>

                <p class="meta">${escapeHTML(formatDate(memory.date))}</p>
                <h3>${escapeHTML(memory.title)}</h3>

                ${
                    memory.note
                        ? `<p class="card-note">${escapeHTML(memory.note)}</p>`
                        : ""
                }
            `;

            card.querySelector(".photo-wrap").onclick =
                () => showMemory(memory.id);

            card.querySelector(".open").onclick =
                () => showMemory(memory.id);

            $("grid").appendChild(card);
        });

        const empty = $("empty");
        empty.classList.toggle("show", filtered.length === 0);

        if (filtered.length === 0 && query) {
            empty.querySelector("h3").textContent = "No memory found.";
            empty.querySelector("p").textContent =
                "Try another title or search word.";
            $("empty-add").hidden = true;
        } else {
            empty.querySelector("h3").textContent =
                "Your story starts here.";
            empty.querySelector("p").textContent =
                "Add your first memory and give it a place in this little album.";
            $("empty-add").hidden = false;
        }
    }

    // Reset the form
    function resetForm() {
        form.reset();

        photoData = null;
        editingId = null;

        $("preview").removeAttribute("src");
        upload.classList.remove("has-image");

        $("error").textContent = "";
        $("form-heading").innerHTML =
            'Save a <em>memory.</em>';

        $("save").textContent = "Save memory ♡";
    }

    // Open the editor
    function openEditor(memory = null) {
        resetForm();

        if (memory) {
            editingId = memory.id;

            $("form-heading").innerHTML =
                'Edit this <em>memory.</em>';

            $("save").textContent = "Update memory ♡";

            $("title").value = memory.title;
            $("date").value = memory.date;
            $("note").value = memory.note || "";

            photoData = memory.photo || null;

            if (photoData) {
                $("preview").src = photoData;
                upload.classList.add("has-image");
            }
        } else {
            $("date").value = new Date()
                .toISOString()
                .slice(0, 10);
        }

        editor.showModal();
    }

    // Show a memory
    function showMemory(id) {
        const memory = memories.find(item => item.id === id);

        if (!memory) return;

        activeId = id;

        $("view-photo").src = memory.photo || "";
        $("view-photo").style.display =
            memory.photo ? "block" : "none";

        $("view-date").textContent = formatDate(memory.date);
        $("view-title").textContent = memory.title;
        $("view-note").textContent = memory.note || "";

        viewer.showModal();
    }

    // Select and compress a photo
    $("photo").addEventListener("change", async () => {
        const file = $("photo").files[0];

        if (!file) return;

        $("error").textContent = "";

        if (!file.type.startsWith("image/")) {
            $("error").textContent =
                "Please choose a valid image.";
            return;
        }

        if (file.size > 25 * 1024 * 1024) {
            $("error").textContent =
                "This image is too large. Choose one under 25 MB.";
            return;
        }

        try {
            $("error").textContent = "Preparing your photograph...";

            photoData = await compressImage(file);

            $("preview").src = photoData;
            upload.classList.add("has-image");

            $("error").textContent = "";
        } catch (error) {
            console.error(error);
            photoData = null;

            $("error").textContent =
                "Could not process this photograph. Try another one.";
        }
    });

    // Save form
    form.addEventListener("submit", async event => {
        event.preventDefault();

        const title = $("title").value.trim();
        const date = $("date").value;

        if (!title || !date) {
            $("error").textContent =
                "Please add a title and date.";
            return;
        }

        if (!photoData && editingId === null) {
            $("error").textContent =
                "Please choose a photograph.";
            return;
        }

        const oldMemory = memories.find(
            item => item.id === editingId
        );

        const memory = {
            ...(oldMemory || {}),
            title,
            date,
            note: $("note").value.trim(),
            photo: photoData || null
        };

        if (editingId !== null) {
            memory.id = editingId;
        }

        try {
            $("save").disabled = true;
            $("save").textContent = "Saving...";

            await saveMemory(memory);

            memories = await getAllMemories();

            editor.close();
            resetForm();
            render();

        } catch (error) {
            console.error("Memory save error:", error);

            if (error.name === "QuotaExceededError") {
                $("error").textContent =
                    "Browser storage is full. Try a smaller photo.";
            } else if (error.name === "SecurityError") {
                $("error").textContent =
                    "Browser storage is blocked. Try opening the page in Chrome or Edge.";
            } else {
                $("error").textContent =
                    "Could not save this memory. Try another photo or browser.";
            }

        } finally {
            $("save").disabled = false;
            $("save").textContent =
                editingId === null
                    ? "Save memory ♡"
                    : "Update memory ♡";
        }
    });

    // Buttons
    $("open-form").onclick = () => openEditor();
    $("empty-add").onclick = () => openEditor();

    $("close-editor").onclick = () => {
        editor.close();
        resetForm();
    };

    $("cancel").onclick = () => {
        editor.close();
        resetForm();
    };

    $("close-view").onclick = () => viewer.close();

    $("search").oninput = render;

    $("edit").onclick = () => {
        const memory = memories.find(
            item => item.id === activeId
        );

        if (memory) {
            viewer.close();
            openEditor(memory);
        }
    };

    $("delete").onclick = async () => {
        const memory = memories.find(
            item => item.id === activeId
        );

        if (!memory) return;

        if (!confirm(`Delete "${memory.title}" from this album?`)) {
            return;
        }

        try {
            await deleteMemory(activeId);

            memories = await getAllMemories();

            viewer.close();
            render();

        } catch (error) {
            console.error(error);
            alert("Could not delete this memory.");
        }
    };

    // Close dialogs when clicking outside
    [editor, viewer].forEach(dialog => {
        dialog.addEventListener("click", event => {
            if (event.target === dialog) {
                dialog.close();
            }
        });
    });

    // Start the album
    async function start() {
        try {
            if (!("indexedDB" in window)) {
                throw new Error("IndexedDB is unavailable.");
            }

            db = await openDB();
            memories = await getAllMemories();

            render();

        } catch (error) {
            console.error("Album startup error:", error);

            $("empty").classList.add("show");
            $("empty").querySelector("h3").textContent =
                "Storage is unavailable.";

            $("empty").querySelector("p").textContent =
                "Open this album in a recent version of Chrome or Edge.";

            $("empty-add").hidden = true;
        }
    }

    start();
});
