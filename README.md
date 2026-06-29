# Simple ORM 🚀

A lightweight, feature-rich ORM-like interface for database operations in Node.js.

Simple ORM operates with **zero external npm dependencies** by leveraging Node 22's native testing runner and built-in, experimental SQLite module (`node:sqlite`). It provides a Mongoose/Sequelize-like developer experience and supports both in-memory object arrays and SQLite databases.

---

## Features

- 🛠 **Schema Definitions & Validations**: Support for fields, types (`string`, `number`, `boolean`, `date`, `object`, `array`), primary keys, required rules, and unique constraints.
- ⚡ **Multi-Adapter Architecture**:
  - `InMemoryAdapter` (Default) — 100% pure JS memory store.
  - `SqliteAdapter` — Real database backend powered by Node 22's native SQLite.
- ⛓ **Chainable Query Builder**: Construct complex queries using `.select()`, `.where()`, `.orWhere()`, `.limit()`, `.offset()`, and `.orderBy()`.
- 🔗 **Relation Engine**: Eager loading (via `.include()`) and dynamic lazy loading getters (e.g. `await user.getPosts()`) for `HasMany`, `BelongsTo`, and `HasOne` relationships.
- 💾 **Active Record Pattern**: Direct `.save()` and `.destroy()` helper methods on instantiated rows.

---

## Installation & Setup

No `npm install` of external dependencies is needed. Just clone the library and run it directly in Node 22.

```bash
# Verify your Node version (requires Node 22.5.0+)
node -v
```

---

## Getting Started

### 1. Connection Configurations

Configure the default connection globally. By default, if `connect()` is not called, the ORM initializes with a zero-warning in-memory database.

```javascript
const { connect, model } = require('./src');

// Option A: (Default) Run in-memory (No warnings, no dependencies)
// connect({ adapter: 'memory' });

// Option B: Run SQLite database using native Node 22 sqlite
await connect({
  adapter: 'sqlite',
  filepath: 'my-db.sqlite' // Or ':memory:' for an in-memory SQL database
});
```

---

## Schema and Model Definitions

Define models using the simple `model(name, schema)` API.

```javascript
const User = model('User', {
  id: { type: 'number', primary: true }, // Auto-increments in SQLite
  name: { type: 'string', required: true },
  email: { type: 'string', unique: true },
  isActive: { type: 'boolean', default: true },
  joinedAt: { type: 'date', default: () => new Date() }
});
```

---

## CRUD Operations

### Create
```javascript
const user = await User.create({
  name: 'John Doe',
  email: 'john@example.com'
});
console.log(user.id); // Automatically generated primary key
```

### Read / Find
```javascript
// Find all users
const users = await User.find();

// Find by conditions (simple object style)
const john = await User.findOne({ name: 'John Doe' });

// Find by ID
const user = await User.findById(1);
```

### Update
```javascript
// Bulk or targeted updates via model
await User.update(1, { name: 'John Updated' });

// Active Record updates via instance
user.name = 'John Saved';
await user.save();
```

### Delete
```javascript
// Delete via model
await User.delete(1);

// Active Record deletion via instance
await user.destroy();
```

---

## Chainable Query Builder

Construct rich database queries with operator modifiers.

```javascript
const products = await Product.query()
  .select('name', 'price')                       // Project specific fields
  .where('category', 'Electronics')              // Implicit '=' operator
  .andWhere('price', '>=', 500)                  // Explicit operators (>, >=, <, <=, !=, like, in)
  .orWhere('isPromoted', true)
  .orderBy('price', 'desc')                      // Sort
  .limit(10)                                     // Limit
  .offset(20)                                    // Offset
  .execute();
```

### Supported Operators
- `=`, `!=`, `>`, `>=`, `<`, `<=`
- `like` (e.g. `.where('name', 'like', '%Shirt%')`)
- `in` (e.g. `.where('category', 'in', ['A', 'B'])`)

---

## Relationships (HasMany, BelongsTo, HasOne)

Define relationships using static methods on the compiled Model classes.

```javascript
const Author = model('Author', {
  id: { type: 'number', primary: true },
  name: { type: 'string', required: true }
});

const Article = model('Article', {
  id: { type: 'number', primary: true },
  title: { type: 'string', required: true },
  authorId: { type: 'number', required: true }
});

// Setup relationships
Author.hasMany(Article, { foreignKey: 'authorId', as: 'articles' });
Article.belongsTo(Author, { foreignKey: 'authorId', as: 'author' });
```

### 1. Eager Loading (Includes)
Fetch records and their related dependencies in exactly two queries (avoiding the N+1 problem).

```javascript
// Fetch all authors with their articles loaded
const authors = await Author.query().include('articles').execute();

console.log(authors[0].articles); // Array of Article instances
```

### 2. Lazy Loading (Getters)
Dynamically pull relationship data using helper methods injected into instances.

```javascript
const author = await Author.findById(1);
const articles = await author.getArticles(); // Dynamically queries the articles table

const article = await Article.findById(10);
const authorRef = await article.getAuthor(); // Dynamically queries the authors table
```

---

## Development and Verification

### Run Showcase Demo
Execute the full-feature interactive demo illustrating all CRUD, query builder, and relationship options.

```bash
npm run demo
```

### Run Tests
Execute the native unit test suite (runs full suites for both In-Memory and SQLite adapters).

```bash
npm test
```
