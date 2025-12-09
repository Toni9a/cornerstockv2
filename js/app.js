document.addEventListener('DOMContentLoaded', () => {
    // =========================================
    // 1. DOM ELEMENTS
    // =========================================
    const container = document.getElementById('app-container');
    const searchBox = document.getElementById('search-box');
    const statsBar = document.getElementById('stats-bar');
    const viewToggleBtn = document.getElementById('view-toggle-btn');
    const reorderBtn = document.getElementById('reorder-btn');
    
    // Filters
    const btnAll = document.getElementById('filter-all');
    const btnMatched = document.getElementById('filter-matched');
    const btnUnmatched = document.getElementById('filter-unmatched');

    // Modals & Buttons
    const bulkBtn = document.getElementById('bulk-btn');
    const bulkModal = document.getElementById('bulk-modal');
    const closeModalBtn = document.getElementById('close-modal-btn');
    const runImportBtn = document.getElementById('run-import-btn');
    const bulkInput = document.getElementById('bulk-input');
    
    const historyBtn = document.getElementById('history-btn');
    const historyModal = document.getElementById('history-modal');
    const closeHistoryBtn = document.getElementById('close-history-btn');
    const historyList = document.getElementById('history-list');
    const clearHistoryBtn = document.getElementById('clear-history-btn');

    const linkModal = document.getElementById('link-modal');
    const linkSearch = document.getElementById('link-search');
    const linkResults = document.getElementById('link-results');
    const closeLinkBtn = document.getElementById('close-link-btn');
    const linkModalTitle = document.getElementById('link-modal-title');

    // Sanity & Add Item
    const sanityBtn = document.getElementById('sanity-btn');
    const sanityModal = document.getElementById('sanity-modal');
    const closeSanityBtn = document.getElementById('close-sanity-btn');
    const sanityResults = document.getElementById('sanity-results');

    const addItemBtn = document.getElementById('add-item-btn');
    const addItemModal = document.getElementById('add-item-modal');
    const closeAddBtn = document.getElementById('close-add-btn');
    const saveNewItemBtn = document.getElementById('save-new-item-btn');
    const newItemName = document.getElementById('new-item-name');
    const newItemTarget = document.getElementById('new-item-target');

    const exportBtn = document.getElementById('export-btn');

    // =========================================
    // 2. STATE MANAGEMENT
    // =========================================
    let inventory = []; 
    let supplierList = []; 
    let currentFilter = 'all'; 
    let currentView = 'shelf'; 
    let isReorderMode = false;
    let importHistory = []; 
    
    // Linking State
    let activeLinkItem = null; 
    let activeReverseLinkSupplier = null; 

    // =========================================
    // 3. INITIALIZATION
    // =========================================
    function init() {
        console.log("Initializing Stock Manager V15 (Full)...");
        
        // --- CRITICAL FIX: RESET ARRAYS BEFORE REBUILDING ---
        inventory = []; 
        supplierList = []; 
        // ----------------------------------------------------

        // Reset UI Modals
        [bulkModal, historyModal, linkModal, sanityModal, addItemModal].forEach(m => { 
            if(m) m.classList.remove('active'); 
        });

        // Load Persistent Data from LocalStorage
        const savedHistory = localStorage.getItem('cornerstock_history');
        if (savedHistory) importHistory = JSON.parse(savedHistory);

        const savedCounts = JSON.parse(localStorage.getItem('cornerstock_counts') || '{}');
        const prevCounts = JSON.parse(localStorage.getItem('cornerstock_prev_counts') || '{}');
        const savedLinks = JSON.parse(localStorage.getItem('cornerstock_links') || '{}');
        const savedExpiry = JSON.parse(localStorage.getItem('cornerstock_expiry') || '{}');
        
        // Load Custom Data (New Items & Order)
        const customShelfItems = JSON.parse(localStorage.getItem('cornerstock_custom_shelf_items') || '[]');
        const customSupplierItems = JSON.parse(localStorage.getItem('cornerstock_custom_supplier_items') || '[]');
        const shelfOrder = JSON.parse(localStorage.getItem('cornerstock_shelf_order') || '{}');

        // 1. Prepare Supplier List (Merge Default + Custom)
        if (window.supplierData) {
            supplierList = JSON.parse(JSON.stringify(window.supplierData)); // Deep copy to avoid mutating original
        }
        
        // Inject Custom Supplier Items (Prevent Duplicates)
        customSupplierItems.forEach(custom => {
            let cat = supplierList.find(c => c.category === custom.category);
            if (!cat) {
                cat = { category: custom.category, items: [] };
                supplierList.push(cat);
            }
            // Only add if not already there
            if (!cat.items.includes(custom.name)) {
                cat.items.push(custom.name);
            }
        });

        // 2. Prepare Inventory (Layout)
        if (window.layoutData) {
            window.layoutData.forEach(shelf => {
                let itemsForShelf = [...shelf.items];

                // Inject Custom Shelf Items
                const customsForThisShelf = customShelfItems.filter(i => i.shelfId === shelf.id);
                itemsForShelf = itemsForShelf.concat(customsForThisShelf);

                // SORTING LOGIC
                if (shelfOrder[shelf.id]) {
                    const orderMap = shelfOrder[shelf.id]; 
                    itemsForShelf.sort((a, b) => {
                        const indexA = orderMap.indexOf(a.id);
                        const indexB = orderMap.indexOf(b.id);
                        // If both have saved positions, sort by them
                        if (indexA !== -1 && indexB !== -1) return indexA - indexB;
                        // If one is new, put it at the end
                        if (indexA !== -1) return -1;
                        if (indexB !== -1) return 1;
                        return 0; 
                    });
                } else {
                    // Default Sort (Row/Col)
                    itemsForShelf.sort((a, b) => {
                        if (a.rowIndex === b.rowIndex) return a.colIndex - b.colIndex;
                        return a.rowIndex - b.rowIndex;
                    });
                }

                // Build Inventory Objects
                itemsForShelf.forEach(item => {
                    let matchedItem = null;
                    let suggestions = [];

                    // --- MATCHING LOGIC WITH EXPLICIT UNLINK CHECK ---
                    if (savedLinks[item.id]) {
                        // If saved value is 'EXPLICIT_UNLINK', we deliberately leave matchedItem null
                        // Otherwise, we use the saved match
                        if (savedLinks[item.id] !== 'EXPLICIT_UNLINK') {
                            matchedItem = savedLinks[item.id];
                        }
                    } else {
                        // Only run auto-match if user has never touched this item's link status
                        const matchResult = findMatchOrSuggestions(item.name);
                        matchedItem = matchResult.bestMatch;
                        suggestions = matchResult.suggestions;
                    }
                    
                    // Values
                    const savedQty = savedCounts[item.id];
                    const prevQty = prevCounts[item.id];
                    const expiryDate = savedExpiry[item.id] || "";
                    const defaultQty = (item.quantity !== undefined) ? item.quantity : 0;
                    
                    inventory.push({
                        id: item.id,
                        type: 'layout',
                        shelf: shelf.name,
                        shelfId: shelf.id,
                        name: item.name,
                        rowIndex: item.rowIndex || 0,
                        colIndex: item.colIndex || 0,
                        qty: (savedQty !== undefined) ? savedQty : defaultQty,
                        prevQty: (prevQty !== undefined) ? prevQty : null,
                        expiry: expiryDate,
                        matchedSupplierItem: matchedItem, 
                        suggestions: suggestions,
                        isCustom: item.isCustom || false
                    });
                });
            });
        }

        setupEventListeners();
        renderApp();
        updateStats();
    }

    // =========================================
    // 4. PERSISTENCE & HELPERS
    // =========================================
    function saveQuantities() {
        const counts = {};
        inventory.forEach(item => { if (item.qty > 0) counts[item.id] = item.qty; });
        localStorage.setItem('cornerstock_counts', JSON.stringify(counts));
    }

    function saveExpiry(itemId, dateStr) {
        const savedExpiry = JSON.parse(localStorage.getItem('cornerstock_expiry') || '{}');
        savedExpiry[itemId] = dateStr;
        localStorage.setItem('cornerstock_expiry', JSON.stringify(savedExpiry));
        // Update local state immediately
        const item = inventory.find(i => i.id === itemId);
        if(item) item.expiry = dateStr;
    }

    function saveLink(itemId, supplierItem) {
        const savedLinks = JSON.parse(localStorage.getItem('cornerstock_links') || '{}');
        savedLinks[itemId] = supplierItem;
        localStorage.setItem('cornerstock_links', JSON.stringify(savedLinks));
    }

    function saveOrder() {
        const orderMap = {};
        inventory.forEach(item => {
            if (!orderMap[item.shelfId]) orderMap[item.shelfId] = [];
            orderMap[item.shelfId].push(item.id);
        });
        localStorage.setItem('cornerstock_shelf_order', JSON.stringify(orderMap));
    }

    function findMatchOrSuggestions(layoutName) {
        if (!supplierList) return { bestMatch: null, suggestions: [] };
        const layoutTokens = tokenize(layoutName);
        let allCandidates = [];

        supplierList.forEach(cat => {
            cat.items.forEach(item => {
                const suppName = (typeof item === 'string') ? item : item.name;
                const score = calculateScore(layoutTokens, suppName);
                if (score > 0) allCandidates.push({ category: cat.category, name: suppName, score: score });
            });
        });

        allCandidates.sort((a, b) => b.score - a.score);
        let bestMatch = null;
        if (allCandidates.length > 0 && allCandidates[0].score >= 0.65) bestMatch = allCandidates[0];
        const suggestions = allCandidates.slice(0, 3);
        return { bestMatch, suggestions };
    }

    function tokenize(str) { return str.toLowerCase().replace(/[^\w\s]/g, '').split(/\s+/).filter(w => w.length > 0); }
    
    function calculateScore(layoutTokens, supplierStr) {
        const supplierTokens = tokenize(supplierStr);
        let matches = 0;
        layoutTokens.forEach(lToken => {
            if (supplierTokens.some(sToken => sToken.includes(lToken) || lToken.includes(sToken))) matches++;
        });
        return matches / layoutTokens.length;
    }

    // =========================================
    // 5. CORE FEATURES
    // =========================================

    // --- REORDERING ---
    function moveItem(itemId, direction) {
        const index = inventory.findIndex(i => i.id === itemId);
        if (index === -1) return;
        
        const item = inventory[index];
        const newIndex = index + direction;

        // Bounds check
        if (newIndex < 0 || newIndex >= inventory.length) return;

        const neighbor = inventory[newIndex];
        
        // Only swap if they are on the same shelf
        if (neighbor.shelfId !== item.shelfId) return;

        // Swap in array
        inventory[index] = neighbor;
        inventory[newIndex] = item;

        // Save new order
        saveOrder();
        renderApp();
    }

    // --- SANITY CHECK ---
    function runSanityCheck() {
        sanityResults.innerHTML = '';
        
        // 1. Check for Double Linking
        const linkCounts = {};
        inventory.forEach(item => {
            if (item.matchedSupplierItem) {
                const key = item.matchedSupplierItem.name;
                if (!linkCounts[key]) linkCounts[key] = [];
                linkCounts[key].push(item.name);
            }
        });

        let issuesFound = false;
        
        // Render Double Links
        for (const [suppName, shelfItems] of Object.entries(linkCounts)) {
            if (shelfItems.length > 1) {
                issuesFound = true;
                const div = document.createElement('div');
                div.className = 'sanity-item';
                div.innerHTML = `<strong>Double Link Detected:</strong> Supplier Item "<em>${suppName}</em>" is linked to multiple shelf items: <br> • ${shelfItems.join('<br> • ')}`;
                sanityResults.appendChild(div);
            }
        }

        // 2. Check for High Quantities
        inventory.forEach(item => {
            if (item.qty > 100) { 
                issuesFound = true;
                const div = document.createElement('div');
                div.className = 'sanity-item';
                div.innerHTML = `<strong>High Quantity Alert:</strong> "<em>${item.name}</em>" has ${item.qty} units. Is this a typo?`;
                sanityResults.appendChild(div);
            }
        });

        if (!issuesFound) {
            sanityResults.innerHTML = '<p style="text-align:center; color:#27ae60; font-weight:bold;">No issues found! Your data looks clean.</p>';
        }

        sanityModal.classList.add('active');
    }

    // --- ADD NEW ITEM ---
    function openAddItemModal() {
        newItemName.value = '';
        newItemTarget.innerHTML = '';
        
        // Group 1: Shelves
        const optGroupShelf = document.createElement('optgroup');
        optGroupShelf.label = "Add to Shelf (Inventory)";
        if (window.layoutData) {
            window.layoutData.forEach(shelf => {
                const opt = document.createElement('option');
                opt.value = `SHELF::${shelf.id}::${shelf.name}`;
                opt.textContent = `Shelf: ${shelf.name}`;
                optGroupShelf.appendChild(opt);
            });
        }
        newItemTarget.appendChild(optGroupShelf);

        // Group 2: Supplier Categories
        const optGroupSupp = document.createElement('optgroup');
        optGroupSupp.label = "Add to Supplier List";
        if (supplierList) {
            supplierList.forEach(cat => {
                const opt = document.createElement('option');
                opt.value = `SUPP::${cat.category}`;
                opt.textContent = `Supplier Cat: ${cat.category}`;
                optGroupSupp.appendChild(opt);
            });
        }
        // Custom Category Option
        const optCustom = document.createElement('option');
        optCustom.value = `SUPP::Custom`;
        optCustom.textContent = `Supplier Cat: Custom`;
        optGroupSupp.appendChild(optCustom);
        newItemTarget.appendChild(optGroupSupp);

        addItemModal.classList.add('active');
    }

    function saveNewItem() {
        const name = newItemName.value.trim();
        const target = newItemTarget.value;
        if (!name) return alert("Please enter a name.");

        const [type, id, extra] = target.split('::');

        if (type === 'SHELF') {
            // Add to Shelf
            const newItem = {
                id: `custom-${Date.now()}`,
                shelfId: id,
                name: name,
                isCustom: true,
                quantity: 0
            };
            
            // Save to LocalStorage
            const customs = JSON.parse(localStorage.getItem('cornerstock_custom_shelf_items') || '[]');
            customs.push(newItem);
            localStorage.setItem('cornerstock_custom_shelf_items', JSON.stringify(customs));
            
            // Reload
            alert(`Added "${name}" to shelf.`);
            init(); // Re-init to load new data
        } else {
            // Add to Supplier
            const category = (id === 'Custom') ? 'Custom Items' : id;
            const newItem = { category: category, name: name };
            
            // Save to LocalStorage
            const customs = JSON.parse(localStorage.getItem('cornerstock_custom_supplier_items') || '[]');
            customs.push(newItem);
            localStorage.setItem('cornerstock_custom_supplier_items', JSON.stringify(customs));
            
            alert(`Added "${name}" to supplier list.`);
            init(); // Re-init
        }
        addItemModal.classList.remove('active');
    }

    // =========================================
    // 6. IMPORT / EXPORT LOGIC
    // =========================================
    function handleBulkImport(text) {
        const lines = text.split('\n');
        let pendingAnchor = null; 
        let cursorItem = null;    
        let currentShelfContext = null; 
        let updatedItemsCount = 0;
        let actionLog = []; // Log actions for history

        lines.forEach(line => {
            const cleanLine = line.trim();
            if (!cleanLine) return;

            // 1. Detect Shelf Header
            const shelfMatch = window.layoutData.find(s => cleanLine.toLowerCase().includes(s.name.toLowerCase().split(' ')[0])); 
            if (shelfMatch && cleanLine.length > 3 && !/^\d/.test(cleanLine)) { 
                currentShelfContext = shelfMatch.name;
                pendingAnchor = null;
                cursorItem = null;
                actionLog.push({ type: 'info', text: `📍 Context: ${currentShelfContext}` });
                return;
            }

            // 2. Detect Row
            if (cleanLine.toLowerCase().startsWith('row')) {
                pendingAnchor = null;
                cursorItem = null;
                actionLog.push({ type: 'info', text: `👉 New Row` });
                return;
            }

            // 3. Detect "Quantity - Name"
            const mixedMatch = cleanLine.match(/^(\d+)[\s-]*([a-zA-Z].*)/);
            if (mixedMatch) {
                const qty = parseInt(mixedMatch[1]);
                const namePart = mixedMatch[2];
                const item = findItemByName(namePart, currentShelfContext);

                if (item) {
                    item.qty = qty;
                    updatedItemsCount++;
                    cursorItem = getNextItemInRow(item);
                    pendingAnchor = null;
                    actionLog.push({ type: 'success', text: `✅ "${item.name}" -> ${qty}` });
                } else {
                    actionLog.push({ type: 'error', text: `❌ Not found: "${namePart}"` });
                }
                return;
            }

            // 4. Detect Just Number
            if (/^\d+$/.test(cleanLine)) {
                const qty = parseInt(cleanLine);

                // Case A: Anchor
                if (pendingAnchor) {
                    pendingAnchor.qty = qty;
                    updatedItemsCount++;
                    actionLog.push({ type: 'success', text: `✅ Anchor "${pendingAnchor.name}" -> ${qty}` });
                    cursorItem = getNextItemInRow(pendingAnchor);
                    pendingAnchor = null;
                }
                // Case B: Flow
                else if (cursorItem) {
                    cursorItem.qty = qty;
                    updatedItemsCount++;
                    actionLog.push({ type: 'success', text: `➡️ Flow "${cursorItem.name}" -> ${qty}` });
                    cursorItem = getNextItemInRow(cursorItem);
                }
                // Case C: Lost
                else {
                    actionLog.push({ type: 'error', text: `⚠️ Orphan Number: ${qty}` });
                }
                return;
            }

            // 5. Detect Just Name (Anchor)
            const anchor = findItemByName(cleanLine, currentShelfContext);
            if (anchor) {
                pendingAnchor = anchor;
                cursorItem = null; 
                currentShelfContext = anchor.shelf;
                actionLog.push({ type: 'info', text: `⚓ Anchored: "${anchor.name}"` });
            } else {
                actionLog.push({ type: 'error', text: `❌ Unknown: "${cleanLine}"` });
            }
        });

        // Save Log
        const historyEntry = {
            id: Date.now(),
            time: new Date().toLocaleTimeString(),
            rawText: text,
            summary: `Updated ${updatedItemsCount} items.`,
            logs: actionLog
        };
        importHistory.unshift(historyEntry);
        localStorage.setItem('cornerstock_history', JSON.stringify(importHistory));
        
        saveQuantities();
        renderApp();
        updateStats();
    }

    // =========================================
    // 7. RENDERERS
    // =========================================
    function renderApp() {
        container.innerHTML = '';
        container.className = isReorderMode ? 'reorder-mode' : '';
        if (currentView === 'shelf') { renderShelfView(); } else { renderSupplierView(); }
    }

    function renderShelfView() {
        viewToggleBtn.textContent = "Switch to Supplier View";
        viewToggleBtn.style.backgroundColor = "#3498db"; 
        
        const shelves = {};
        inventory.forEach(item => {
            if (currentFilter === 'matched' && !item.matchedSupplierItem) return;
            if (currentFilter === 'unmatched' && item.matchedSupplierItem) return;
            if (searchBox.value && !item.name.toLowerCase().includes(searchBox.value.toLowerCase())) return;
            if (!shelves[item.shelf]) shelves[item.shelf] = [];
            shelves[item.shelf].push(item);
        });

        for (const [shelfName, items] of Object.entries(shelves)) {
            const section = document.createElement('div');
            section.className = 'shelf-section';
            section.innerHTML = `<h2 class="shelf-title">${shelfName}</h2>`;
            items.forEach(item => section.appendChild(createItemCard(item)));
            container.appendChild(section);
        }
    }

    function renderSupplierView() {
        viewToggleBtn.textContent = "Switch to Shelf Layout";
        viewToggleBtn.style.backgroundColor = "#8e44ad"; 
        if (!supplierList) return;
        
        supplierList.forEach(cat => {
            const section = document.createElement('div');
            section.className = 'supplier-category';
            section.innerHTML = `<h2 class="supplier-title">${cat.category}</h2>`;
            let hasItems = false;
            
            cat.items.forEach(suppItem => {
                const suppName = (typeof suppItem === 'string') ? suppItem : suppItem.name;
                const matchedInventoryItems = inventory.filter(i => i.matchedSupplierItem && i.matchedSupplierItem.name === suppName);
                const totalQty = matchedInventoryItems.reduce((sum, i) => sum + i.qty, 0);
                
                if (searchBox.value && !suppName.toLowerCase().includes(searchBox.value.toLowerCase())) return;
                hasItems = true;
                
                const div = document.createElement('div');
                div.className = 'item-card';

                if (matchedInventoryItems.length > 0) {
                    // Item is Linked - Show breakdown
                    let linksHtml = '';
                    matchedInventoryItems.forEach(invItem => {
                        linksHtml += `
                            <div class="supplier-link-row">
                                <span>📍 ${invItem.name} <span style="color:#999">(${invItem.shelf})</span></span>
                                <div style="display:flex; align-items:center;">
                                    <input type="date" class="expiry-input" value="${invItem.expiry || ''}" title="Expiration Date">
                                    <div class="qty-controls" style="transform:scale(0.85); margin-left:10px;">
                                        <button class="qty-btn minus-link" data-id="${invItem.id}">-</button>
                                        <input class="qty-input input-link" data-id="${invItem.id}" value="${invItem.qty}" style="width:35px;">
                                        <button class="qty-btn plus-link" data-id="${invItem.id}">+</button>
                                    </div>
                                    <button class="link-edit-btn" onclick="openLinkModal(inventory.find(i=>i.id==='${invItem.id}'))">Edit Link</button>
                                </div>
                            </div>`;
                    });

                    div.innerHTML = `
                        <div class="item-info"><span class="item-name">${suppName}</span></div>
                        <div class="qty-controls"><span style="font-size:1.4rem; font-weight:bold; margin-right:15px; color:#2c3e50;">${totalQty}</span></div>
                        <div class="supplier-links-container">${linksHtml}</div>
                    `;
                    
                    // Bind events for the mini controls in Supplier View
                    const minis = div.querySelectorAll('.supplier-link-row');
                    minis.forEach(row => {
                        const minus = row.querySelector('.minus-link');
                        const plus = row.querySelector('.plus-link');
                        const input = row.querySelector('.input-link');
                        const dateInput = row.querySelector('.expiry-input');
                        
                        const id = input.getAttribute('data-id');
                        const item = inventory.find(i => i.id === id);
                        
                        minus.onclick = () => { if(item.qty>0) item.qty--; input.value = item.qty; saveQuantities(); renderApp(); updateStats(); };
                        plus.onclick = () => { item.qty++; input.value = item.qty; saveQuantities(); renderApp(); updateStats(); };
                        
                        // Expiry Logic
                        dateInput.onchange = (e) => saveExpiry(item.id, e.target.value);
                    });

                } else {
                    // Item Not Found - Show Map Button
                    div.innerHTML = `
                        <div class="item-info">
                            <span class="item-name">${suppName}</span>
                            <span class="badge badge-missing">Not Found</span>
                            <button class="map-btn">Map to Shelf Item</button>
                        </div>
                        <div class="qty-controls"><span style="font-size:1.4rem; font-weight:bold; margin-right:15px; color:#bdc3c7;">0</span></div>
                    `;
                    div.querySelector('.map-btn').addEventListener('click', () => openReverseLinkModal(suppName, cat.category));
                }
                section.appendChild(div);
            });
            if (hasItems) container.appendChild(section);
        });
    }

    function createItemCard(item) {
        const div = document.createElement('div');
        div.className = 'item-card';
        
        let badgeHtml = item.isCustom ? '<span class="badge badge-custom">Custom</span>' : '<span class="badge badge-layout">Unmatched</span>';
        let supplierText = '';

        if (item.matchedSupplierItem) {
            badgeHtml = `<span class="badge badge-match">Linked</span>`;
            if (item.isCustom) badgeHtml += `<span class="badge badge-custom">Custom</span>`;
            supplierText = `<span class="matched-text">🔗 ${item.matchedSupplierItem.name}</span>`;
        } 

        let prevText = item.prevQty !== null ? `<span class="prev-qty">(Last: ${item.prevQty})</span>` : '';

        const reorderHtml = `
            <div class="reorder-controls">
                <button class="reorder-btn reorder-up">▲</button>
                <button class="reorder-btn reorder-down">▼</button>
            </div>`;

        div.innerHTML = `
            ${reorderHtml}
            <div class="item-info">
                <span class="item-name">${item.name} ${prevText}</span> ${badgeHtml}
                <button class="link-btn">Edit Link</button>
                <input type="date" class="expiry-input" value="${item.expiry || ''}" placeholder="Expiry">
                ${supplierText ? `<div>${supplierText}</div>` : ''}
            </div>
            <div class="qty-controls">
                <button class="qty-btn minus">-</button>
                <input type="number" class="qty-input" value="${item.qty}">
                <button class="qty-btn plus">+</button>
            </div>
        `;
        
        // Button Events
        div.querySelector('.link-btn').onclick = () => openLinkModal(item);
        div.querySelector('.expiry-input').onchange = (e) => saveExpiry(item.id, e.target.value);

        const input = div.querySelector('.qty-input');
        div.querySelector('.minus').onclick = () => { if (item.qty > 0) { item.qty--; input.value = item.qty; updateStats(); saveQuantities(); } };
        div.querySelector('.plus').onclick = () => { item.qty++; input.value = item.qty; updateStats(); saveQuantities(); };
        input.oninput = (e) => { item.qty = parseInt(e.target.value) || 0; updateStats(); saveQuantities(); };

        div.querySelector('.reorder-up').onclick = () => moveItem(item.id, -1);
        div.querySelector('.reorder-down').onclick = () => moveItem(item.id, 1);

        return div;
    }

    // =========================================
    // 8. HELPERS & ACTIONS
    // =========================================
    function openLinkModal(item) {
        activeLinkItem = item; activeReverseLinkSupplier = null;
        linkModalTitle.textContent = `Link "${item.name}" to Supplier Item:`;
        linkSearch.placeholder = "Search supplier list..."; linkSearch.value = '';
        renderLinkResults(''); linkModal.classList.add('active'); linkSearch.focus();
    }

    function openReverseLinkModal(supplierItemName, supplierCategory) {
        activeLinkItem = null; activeReverseLinkSupplier = { name: supplierItemName, category: supplierCategory };
        linkModalTitle.textContent = `Map "${supplierItemName}" to Shelf Item:`;
        linkSearch.placeholder = "Search shelf list..."; linkSearch.value = '';
        renderLinkResults(''); linkModal.classList.add('active'); linkSearch.focus();
    }

    function renderLinkResults(filterText) {
        linkResults.innerHTML = '';
        const lowerFilter = filterText.toLowerCase();
        let count = 0;

        if (activeLinkItem) {
            // MODE 1: Linking Layout -> Supplier
            if (activeLinkItem.matchedSupplierItem) {
                const unlinkDiv = document.createElement('div');
                unlinkDiv.className = 'link-result-item'; unlinkDiv.style.color = '#c0392b';
                unlinkDiv.innerHTML = `<strong>❌ Unlink Item</strong>`;
                unlinkDiv.addEventListener('click', () => {
                    activeLinkItem.matchedSupplierItem = null;
                    const savedLinks = JSON.parse(localStorage.getItem('cornerstock_links') || '{}');
                    // Mark as EXPLICITLY UNLINKED to prevent auto-match from restoring it
                    savedLinks[activeLinkItem.id] = 'EXPLICIT_UNLINK'; 
                    localStorage.setItem('cornerstock_links', JSON.stringify(savedLinks));
                    linkModal.classList.remove('active'); renderApp(); updateStats();
                });
                linkResults.appendChild(unlinkDiv);
            }
            if (supplierList) {
                supplierList.forEach(cat => {
                    cat.items.forEach(item => {
                        if (count > 50) return;
                        const suppName = (typeof item === 'string') ? item : item.name;
                        if (lowerFilter && !suppName.toLowerCase().includes(lowerFilter)) return;
                        const div = document.createElement('div');
                        div.className = 'link-result-item';
                        div.innerHTML = `<div class="link-result-cat">${cat.category}</div><div class="link-result-name">${suppName}</div>`;
                        div.onclick = () => {
                            const newLink = { category: cat.category, name: suppName };
                            activeLinkItem.matchedSupplierItem = newLink;
                            saveLink(activeLinkItem.id, newLink);
                            linkModal.classList.remove('active'); renderApp(); updateStats();
                        };
                        linkResults.appendChild(div); count++;
                    });
                });
            }
        } else if (activeReverseLinkSupplier) {
            // MODE 2: Linking Supplier -> Layout
            inventory.forEach(invItem => {
                if (count > 50) return;
                if (lowerFilter && !invItem.name.toLowerCase().includes(lowerFilter)) return;
                const div = document.createElement('div');
                div.className = 'link-result-item';
                div.innerHTML = `<div class="link-result-cat">${invItem.shelf}</div><div class="link-result-name">${invItem.name}</div>`;
                div.onclick = () => {
                    invItem.matchedSupplierItem = activeReverseLinkSupplier;
                    saveLink(invItem.id, activeReverseLinkSupplier);
                    linkModal.classList.remove('active'); renderApp(); updateStats();
                };
                linkResults.appendChild(div); count++;
            });
        }
        if (count === 0) linkResults.innerHTML += '<div style="padding:10px; color:#999;">No matches found.</div>';
    }

    function renderHistory() {
        historyList.innerHTML = '';
        if (importHistory.length === 0) { historyList.innerHTML = '<p style="text-align:center; color:#999;">No imports yet.</p>'; return; }
        importHistory.forEach(entry => {
            const div = document.createElement('div'); div.className = 'history-item';
            let logHtml = '';
            if (entry.logs && entry.logs.length > 0) {
                entry.logs.forEach(l => {
                    let c = l.type === 'success' ? '#2ecc71' : l.type === 'error' ? '#e74c3c' : '#3498db';
                    logHtml += `<div class="log-line" style="color:${c}">${l.text}</div>`;
                });
            }
            div.innerHTML = `
                <div class="history-header"><span>${entry.time}</span><span style="font-family:monospace">ID: ${entry.id.toString().slice(-4)}</span></div>
                <div class="history-body"><div class="history-summary">${entry.summary}</div><div class="toggle-log-btn" onclick="document.getElementById('log-${entry.id}').classList.toggle('open')">Show/Hide Details</div><div id="log-${entry.id}" class="history-log">${logHtml}</div></div>
            `;
            historyList.appendChild(div);
        });
    }

    function findItemByName(nameStr, preferredShelf) {
        const search = nameStr.toLowerCase().replace(/[^\w\s]/g, '');
        if (preferredShelf) {
            const shelfItems = inventory.filter(i => i.shelf === preferredShelf);
            const match = shelfItems.find(i => i.name.toLowerCase().replace(/[^\w\s]/g, '').includes(search));
            if (match) return match;
        }
        return inventory.find(i => i.name.toLowerCase().replace(/[^\w\s]/g, '').includes(search));
    }
    
    function getNextItemInRow(currentItem) {
        if (!currentItem) return null;
        const shelfItems = inventory.filter(i => i.shelfId === currentItem.shelfId);
        const idx = shelfItems.findIndex(i => i.id === currentItem.id);
        if (idx !== -1 && idx < shelfItems.length - 1) return shelfItems[idx + 1];
        return null;
    }
    
    function updateStats() {
        const totalItems = inventory.length;
        const totalQty = inventory.reduce((sum, item) => sum + item.qty, 0);
        const matchedCount = inventory.filter(i => i.matchedSupplierItem).length;
        statsBar.innerHTML = `Items: <b>${totalItems}</b> | Matched: <b>${matchedCount}</b> | Total Qty: <b>${totalQty}</b>`;
    }

    // =========================================
    // 9. EVENT LISTENERS
    // =========================================
    function setupEventListeners() {
        // Safe helper to prevent crashes if a button is missing
        const addSafeListener = (el, event, handler) => { if (el) el.addEventListener(event, handler); };

        [btnAll, btnMatched, btnUnmatched].forEach(btn => {
            addSafeListener(btn, 'click', (e) => {
                [btnAll, btnMatched, btnUnmatched].forEach(b => b && b.classList.remove('active')); 
                e.target.classList.add('active');
                if (e.target === btnAll) currentFilter = 'all';
                if (e.target === btnMatched) currentFilter = 'matched';
                if (e.target === btnUnmatched) currentFilter = 'unmatched';
                renderApp();
            });
        });

        addSafeListener(searchBox, 'input', renderApp);
        
        // --- VIEW TOGGLE (The one you asked about) ---
        addSafeListener(viewToggleBtn, 'click', () => { 
            currentView = (currentView === 'shelf') ? 'supplier' : 'shelf'; 
            renderApp(); 
        });

        addSafeListener(reorderBtn, 'click', () => { 
            isReorderMode = !isReorderMode; 
            reorderBtn.classList.toggle('active'); 
            renderApp(); 
        });

        // Modals
        addSafeListener(bulkBtn, 'click', () => { if(bulkModal) bulkModal.classList.add('active'); });
        addSafeListener(closeModalBtn, 'click', () => { if(bulkModal) bulkModal.classList.remove('active'); });
        addSafeListener(runImportBtn, 'click', () => {
            if(bulkInput) {
                const textToImport = bulkInput.value; 
                if(bulkModal) bulkModal.classList.remove('active'); 
                bulkInput.value = '';
                setTimeout(() => { handleBulkImport(textToImport); }, 50);
            }
        });

        addSafeListener(historyBtn, 'click', () => { renderHistory(); if(historyModal) historyModal.classList.add('active'); });
        addSafeListener(closeHistoryBtn, 'click', () => { if(historyModal) historyModal.classList.remove('active'); });
        addSafeListener(clearHistoryBtn, 'click', () => { if(confirm("Clear log?")) { importHistory = []; localStorage.removeItem('cornerstock_history'); renderHistory(); } });

        addSafeListener(linkSearch, 'input', (e) => renderLinkResults(e.target.value));
        addSafeListener(closeLinkBtn, 'click', () => { if(linkModal) linkModal.classList.remove('active'); });

        addSafeListener(sanityBtn, 'click', runSanityCheck);
        addSafeListener(closeSanityBtn, 'click', () => { if(sanityModal) sanityModal.classList.remove('active'); });

        addSafeListener(addItemBtn, 'click', openAddItemModal);
        addSafeListener(closeAddBtn, 'click', () => { if(addItemModal) addItemModal.classList.remove('active'); });
        addSafeListener(saveNewItemBtn, 'click', saveNewItem);

        addSafeListener(exportBtn, 'click', () => {
            if(confirm("Exporting will save current counts as 'Previous Count' for next time. Proceed?")) {
                const currentCounts = {};
                inventory.forEach(item => { if (item.qty > 0) currentCounts[item.id] = item.qty; });
                localStorage.setItem('cornerstock_prev_counts', JSON.stringify(currentCounts));
                
                const dateStr = new Date().toISOString().split('T')[0];
                let csv = "ShelfID,Shelf Name,Row,Col,Item Name,Expiry,Supplier Match,Quantity,Previous Qty\n";
                inventory.forEach(item => {
                    const matchName = item.matchedSupplierItem ? item.matchedSupplierItem.name : "N/A";
                    csv += `${item.shelfId},${item.shelf},${item.rowIndex},${item.colIndex},${item.name.replace(/,/g,'')},${item.expiry || ''},${matchName.replace(/,/g,'')},${item.qty},${item.prevQty || 0}\n`;
                });
                const blob = new Blob([csv], { type: 'text/csv' });
                const url = window.URL.createObjectURL(blob);
                const a = document.createElement('a'); a.href = url; a.download = `stock-count-${dateStr}.csv`; a.click();
                
                setTimeout(() => location.reload(), 1000); 
            }
        });
    }
    
    // Start App
    init();
});