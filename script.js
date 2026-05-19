const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');
const readline = require('readline');

const DB_NAME = 'contacts.db';

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise(resolve => rl.question(q, resolve));

// --- Contact ------------------------------------------------------------------
class Contact {
    constructor(name, phone) {
        this.name = name;
        this.phone = phone;
    }
    toString() { return `${this.name} - ${this.phone}`; }
}

// --- Node (doubly linked list) ------------------------------------------------
class Node {
    constructor(contact) {
        // Each node stores a Contact and links in both directions.
        this.contact = contact;
        this.prev = null;
        this.next = null;
    }
}

// --- HashTable ----------------------------------------------------------------
class HashTable {
    constructor() {
        // Plain JS object used as hash table (equivalent to Python's dict).
        this.data = {};
    }
    put(name, contact)  { this.data[name] = contact; }
    get(name)           { return this.data[name] ?? null; }
    exists(name)        { return name in this.data; }
}

// --- ContactManager -----------------------------------------------------------
class ContactManager {
    constructor(db, dbName = DB_NAME) {
        this.db = db;
        this.dbName = dbName;
        // Doubly linked list pointers for forward/backward traversal.
        this.head = null;
        this.tail = null;
        // Hash table stored separately from the linked list.
        this.hashTable = new HashTable();
    }

    static async create(dbName = DB_NAME) {
        const SQL = await initSqlJs({
            locateFile: (file) => path.join(__dirname, 'node_modules', 'sql.js', 'dist', file),
        });

        let db;
        if (fs.existsSync(dbName)) {
            const fileData = fs.readFileSync(dbName);
            db = new SQL.Database(fileData);
        } else {
            db = new SQL.Database();
        }

        const manager = new ContactManager(db, dbName);
        manager.initDb();
        manager.loadContacts();
        manager._persist();
        return manager;
    }

    _persist() {
        const data = this.db.export();
        fs.writeFileSync(this.dbName, Buffer.from(data));
    }

    initDb() {
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS contacts (
                id    INTEGER PRIMARY KEY AUTOINCREMENT,
                name  TEXT NOT NULL UNIQUE,
                phone TEXT NOT NULL
            )
        `);
    }

    loadContacts() {
        // Rebuild in-memory structures from SQLite at startup.
        const stmt = this.db.prepare('SELECT name, phone FROM contacts ORDER BY id ASC');
        while (stmt.step()) {
            const row = stmt.getAsObject();
            const name = String(row.name);
            const phone = String(row.phone);
            const contact = new Contact(name, phone);
            this.hashTable.put(contact.name, contact);
            this._appendNode(contact);
        }
        stmt.free();
    }

    _appendNode(contact) {
        const node = new Node(contact);
        if (this.head === null) { this.head = node; this.tail = node; return; }
        // Append at tail in O(1).
        this.tail.next = node;
        node.prev = this.tail;
        this.tail = node;
    }

    _naiveContains(text, pattern) {
        // Naive substring search (character-by-character match).
        text = text.toLowerCase();
        pattern = pattern.toLowerCase();
        if (pattern === '') return true;
        const n = text.length, m = pattern.length;
        if (m > n) return false;
        for (let i = 0; i <= n - m; i++) {
            let j = 0;
            while (j < m && text[i + j] === pattern[j]) j++;
            if (j === m) return true;
        }
        return false;
    }

    _showHash(name) {
        // djb2 hash: makes the hash value visible and consistent across runs.
        // (JS objects use internal hashing that is not directly accessible.)
        let hash = 5381;
        for (let i = 0; i < name.length; i++) {
            hash = ((hash << 5) + hash) ^ name.charCodeAt(i);
            hash = hash & hash; // keep 32-bit integer
        }
        console.log(`Hash(name) = ${hash >>> 0}`);
    }

    async addContact() {
        const name = (await ask('Name: ')).trim();
        const phone = (await ask('Phone: ')).trim();
        if (!name || !phone) { console.log('Name and phone are required.'); return; }
        if (this.hashTable.exists(name)) { console.log('This name already exists.'); return; }
        const contact = new Contact(name, phone);
        try {
            const stmt = this.db.prepare('INSERT INTO contacts(name, phone) VALUES(?, ?)');
            stmt.run([name, phone]);
            stmt.free();
            this._persist();
            // Store the same object reference in both structures.
            this.hashTable.put(contact.name, contact);
            this._appendNode(contact);
            console.log('Contact added.');
        } catch { console.log('This name already exists.'); }
    }

    async searchKeyword() {
        const keyword = (await ask('Keyword: ')).trim();
        let found = false;
        let current = this.head;
        // Traverse the linked list with naive substring matching.
        while (current !== null) {
            if (this._naiveContains(current.contact.name, keyword)) {
                console.log(current.contact.toString());
                found = true;
            }
            current = current.next;
        }
        if (!found) console.log('No results.');
    }

    async searchName() {
        const name = (await ask('Exact name: ')).trim();
        this._showHash(name);
        // O(1) average lookup through hash table.
        const contact = this.hashTable.get(name);
        if (contact) console.log(contact.toString());
        else console.log('Contact not found.');
    }

    viewAll(reverse = false) {
        let current = reverse ? this.tail : this.head;
        if (current === null) { console.log('No contacts.'); return; }
        while (current !== null) {
            console.log(current.contact.toString());
            current = reverse ? current.prev : current.next;
        }
    }

    close() {
        this._persist();
        this.db.close();
    }
}

// --- run (outside the class) -------------------------------------------------
async function run(manager) {
    while (true) {
        console.clear();
        console.log('\n1. Add Contact');
        console.log('2. Search by Keyword');
        console.log('3. Search by Exact Name (Hash Table)');
        console.log('4. View All (Forward)');
        console.log('5. View All (Backward)');
        console.log('6. Exit');

        const choice = (await ask('Enter option: ')).trim();

        if      (choice === '1') { await manager.addContact(); }
        else if (choice === '2') { await manager.searchKeyword(); }
        else if (choice === '3') { await manager.searchName(); }
        else if (choice === '4') { manager.viewAll(false); }
        else if (choice === '5') { manager.viewAll(true); }
        else if (choice === '6') { manager.close(); rl.close(); console.log('Bye'); break; }
        else                     { console.log('Invalid option.'); }

        if (choice !== '6') await ask('\nPress Enter to continue...');
    }
}

// --- main --------------------------------------------------------------------
(async () => {
    const manager = await ContactManager.create();
    await run(manager);
})();
