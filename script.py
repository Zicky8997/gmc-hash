import os
import sqlite3

DB_NAME = "contacts.db"


class Contact:
    def __init__(self, name, phone):
        self.name = name
        self.phone = phone

    def __str__(self):
        return f"{self.name} - {self.phone}"


class Node:
    def __init__(self, contact):
        # Each node stores a Contact and links in both directions.
        self.contact = contact
        self.prev = None
        self.next = None


class HashTable:
    def __init__(self):
        self.data = {}

    def put(self, name, contact):
        self.data[name] = contact

    def get(self, name):
        return self.data.get(name)

    def exists(self, name):
        return name in self.data


class ContactManager:
    def __init__(self, db_name=DB_NAME):
        self.conn = sqlite3.connect(db_name)
        # Doubly linked list pointers for forward/backward traversal.
        self.head = None
        self.tail = None
        # Hash table stored separately from the linked list.
        self.hash_table = HashTable()
        self.init_db()
        self.load_contacts()

    def init_db(self):
        self.conn.execute(
            """
            CREATE TABLE IF NOT EXISTS contacts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                phone TEXT NOT NULL
            )
            """
        )
        self.conn.commit()

    def load_contacts(self):
        # Rebuild in-memory structures from SQLite at startup.
        rows = self.conn.execute(
            "SELECT name, phone FROM contacts ORDER BY id ASC"
        ).fetchall()
        for name, phone in rows:
            contact = Contact(name, phone)
            self.hash_table.put(contact.name, contact)
            self._append_node(contact)

    def _append_node(self, contact):
        node = Node(contact)
        if self.head is None:
            self.head = node
            self.tail = node
            return

        # Append at tail in O(1).
        self.tail.next = node
        node.prev = self.tail
        self.tail = node

    def _naive_contains(self, text, pattern):
        # Naive substring search (character-by-character match).
        text = text.lower()
        pattern = pattern.lower()

        if pattern == "":
            return True

        n = len(text)
        m = len(pattern)
        if m > n:
            return False

        i = 0
        while i <= n - m:
            j = 0
            while j < m and text[i + j] == pattern[j]:
                j += 1
            if j == m:
                return True
            i += 1
        return False

    def _show_hash(self, name):
        print(f"Hash(name) = {hash(name)}")

    def add_contact(self):
        name = input("Name: ").strip()
        phone = input("Phone: ").strip()
        if not name or not phone:
            print("Name and phone are required.")
            return

        if self.hash_table.exists(name):
            print("This name already exists.")
            return

        contact = Contact(name, phone)

        try:
            self.conn.execute(
                "INSERT INTO contacts(name, phone) VALUES(?, ?)",
                (contact.name, contact.phone),
            )
            self.conn.commit()
            self.hash_table.put(contact.name, contact)
            self._append_node(contact)
            print("Contact added.")
        except sqlite3.IntegrityError:
            print("This name already exists.")

    def search_keyword(self):
        keyword = input("Keyword: ").strip()
        found = False
        current = self.head

        while current is not None:
            if self._naive_contains(current.contact.name, keyword):
                print(current.contact)
                found = True
            current = current.next

        if not found:
            print("No results.")

    def search_name(self):
        name = input("Exact name: ").strip()
        self._show_hash(name)
        # O(1) average lookup through Python dict hash table.
        contact = self.hash_table.get(name)
        if contact:
            print(contact)
        else:
            print("Contact not found.")

    def view_all(self, reverse=False):
        current = self.tail if reverse else self.head
        if current is None:
            print("No contacts.")
            return

        while current is not None:
            print(current.contact)
            current = current.prev if reverse else current.next


def run(manager):
    while True:
        os.system("cls" if os.name == "nt" else "clear")
        print("\n1. Add Contact")
        print("2. Search by Keyword")
        print("3. Search by Exact Name (Hash Table)")
        print("4. View All (Forward)")
        print("5. View All (Backward)")
        print("6. Exit")

        choice = input("Enter option: ").strip()

        if choice == "1":
            manager.add_contact()
            input("\nPress Enter to continue...")
        elif choice == "2":
            manager.search_keyword()
            input("\nPress Enter to continue...")
        elif choice == "3":
            manager.search_name()
            input("\nPress Enter to continue...")
        elif choice == "4":
            manager.view_all(reverse=False)
            input("\nPress Enter to continue...")
        elif choice == "5":
            manager.view_all(reverse=True)
            input("\nPress Enter to continue...")
        elif choice == "6":
            manager.conn.close()
            print("Bye")
            break
        else:
            print("Invalid option.")
            input("\nPress Enter to continue...")


def main():
    manager = ContactManager()
    run(manager)


if __name__ == "__main__":
    main()
