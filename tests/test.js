const test = require('node:test');
const assert = require('node:assert');
const { ORM, connect, model } = require('../src');

// Run all test cases for both adapters to ensure full compatibility
const configurations = [
  { name: 'InMemoryAdapter', config: { adapter: 'memory' } },
  { name: 'SqliteAdapter (Native node:sqlite)', config: { adapter: 'sqlite', filepath: ':memory:' } }
];

for (const { name: adapterName, config } of configurations) {
  test(`--- Testing Simple ORM with ${adapterName} ---`, async (t) => {

    // Helper to get clean connection
    async function initDB() {
      await connect(config);
    }

    await t.test('Model Definition, Validation, Defaults, and CRUD', async () => {
      await initDB();

      const User = model('User', {
        id: { type: 'number', primary: true },
        name: { type: 'string', required: true },
        email: { type: 'string', unique: true },
        isActive: { type: 'boolean', default: true },
        joinedAt: { type: 'date', default: () => new Date() }
      });

      // 1. Success validation and creation
      const user1 = await User.create({ name: 'John Doe', email: 'john@example.com' });
      assert.strictEqual(user1.name, 'John Doe');
      assert.strictEqual(user1.email, 'john@example.com');
      assert.strictEqual(user1.isActive, true);
      assert.ok(user1.joinedAt instanceof Date);
      assert.ok(user1.id !== undefined && user1.id !== null);

      // 2. Default values when creating
      const user2 = await User.create({ name: 'Jane Doe', email: 'jane@example.com', isActive: false });
      assert.strictEqual(user2.isActive, false);

      // 3. Validation type check (should throw)
      await assert.rejects(
        async () => {
          await User.create({ name: 12345, email: 'bad@example.com' });
        },
        /Validation failed/
      );

      // 4. Validation required check (should throw)
      await assert.rejects(
        async () => {
          await User.create({ email: 'norequiredname@example.com' });
        },
        /Field 'name' is required/
      );

      // 5. Unique constraint (should throw)
      await assert.rejects(
        async () => {
          await User.create({ name: 'John Clone', email: 'john@example.com' });
        },
        /Unique constraint/
      );

      // 6. Find & FindById & FindOne
      const allUsers = await User.find();
      assert.strictEqual(allUsers.length, 2);

      const john = await User.findById(user1.id);
      assert.strictEqual(john.name, 'John Doe');

      const jane = await User.findOne({ name: 'Jane Doe' });
      assert.strictEqual(jane.email, 'jane@example.com');

      // 7. Update via Model.update
      const updatedList = await User.update(user1.id, { name: 'John Updated' });
      assert.strictEqual(updatedList.length, 1);
      assert.strictEqual(updatedList[0].name, 'John Updated');

      // Verify DB change
      const johnRefreshed = await User.findById(user1.id);
      assert.strictEqual(johnRefreshed.name, 'John Updated');

      // 8. Unique constraint on update (should throw)
      await assert.rejects(
        async () => {
          await User.update(user2.id, { email: 'john@example.com' });
        },
        /Unique constraint/
      );

      // 9. Active Record instance `.save()`
      const inst = await User.findById(user2.id);
      inst.name = 'Jane Saved';
      await inst.save();
      
      const janeRefreshed = await User.findById(user2.id);
      assert.strictEqual(janeRefreshed.name, 'Jane Saved');

      // 10. Delete & Active Record instance `.destroy()`
      await User.delete(user1.id);
      const johnDeleted = await User.findById(user1.id);
      assert.strictEqual(johnDeleted, null);

      const instToDelete = await User.findById(user2.id);
      await instToDelete.destroy();
      const janeDeleted = await User.findById(user2.id);
      assert.strictEqual(janeDeleted, null);
    });

    await t.test('Query Builder Chainable Operations', async () => {
      await initDB();

      const Product = model('Product', {
        id: { type: 'number', primary: true },
        name: { type: 'string', required: true },
        price: { type: 'number', required: true },
        category: { type: 'string', required: true }
      });

      await Product.create({ name: 'Laptop', price: 1000, category: 'Electronics' });
      await Product.create({ name: 'Phone', price: 500, category: 'Electronics' });
      await Product.create({ name: 'Shirt', price: 20, category: 'Apparel' });
      await Product.create({ name: 'Jeans', price: 50, category: 'Apparel' });
      await Product.create({ name: 'Shoes', price: 80, category: 'Apparel' });

      // 1. Where filters (=, >, <, like, in)
      const electronics = await Product.query().where('category', 'Electronics').execute();
      assert.strictEqual(electronics.length, 2);

      const expensive = await Product.query().where('price', '>=', 500).execute();
      assert.strictEqual(expensive.length, 2);

      const likeProducts = await Product.query().where('name', 'like', '%Sh%').execute();
      assert.strictEqual(likeProducts.length, 2); // Shirt, Shoes

      const inProducts = await Product.query().where('category', 'in', ['Electronics', 'Apparel']).execute();
      assert.strictEqual(inProducts.length, 5);

      // 2. Logical combinators OR
      const queryOr = await Product.query()
        .where('category', 'Electronics')
        .orWhere('price', '<', 30)
        .execute();
      // Laptop, Phone, Shirt
      assert.strictEqual(queryOr.length, 3);

      // 3. Sorting (orderBy)
      const sortedApparel = await Product.query()
        .where('category', 'Apparel')
        .orderBy('price', 'desc')
        .execute();
      assert.strictEqual(sortedApparel[0].name, 'Shoes'); // 80
      assert.strictEqual(sortedApparel[1].name, 'Jeans'); // 50
      assert.strictEqual(sortedApparel[2].name, 'Shirt'); // 20

      // 4. Pagination (limit, offset)
      const paged = await Product.query()
        .orderBy('price', 'asc')
        .limit(2)
        .offset(1)
        .execute();
      // Sorted: Shirt (20), Jeans (50), Shoes (80), Phone (500), Laptop (1000)
      // Skip 1 (Shirt) -> get Jeans, Shoes
      assert.strictEqual(paged.length, 2);
      assert.strictEqual(paged[0].name, 'Jeans');
      assert.strictEqual(paged[1].name, 'Shoes');

      // 5. Projection (select)
      const projected = await Product.query()
        .select('name', 'price')
        .where('name', 'Laptop')
        .first();
      assert.strictEqual(projected.name, 'Laptop');
      assert.strictEqual(projected.price, 1000);
      assert.strictEqual(projected.category, undefined); // should not exist due to projection

      // 6. Count
      const apparelCount = await Product.query().where('category', 'Apparel').count();
      assert.strictEqual(apparelCount, 3);
    });

    await t.test('Relationships (HasMany, BelongsTo, HasOne)', async () => {
      // Create a fresh ORM connection to clear registries and models
      const localOrm = new ORM(config);
      await localOrm.connect();

      const Author = localOrm.model('Author', {
        id: { type: 'number', primary: true },
        name: { type: 'string', required: true }
      });

      const Article = localOrm.model('Article', {
        id: { type: 'number', primary: true },
        title: { type: 'string', required: true },
        authorId: { type: 'number', required: true }
      });

      const Profile = localOrm.model('Profile', {
        id: { type: 'number', primary: true },
        bio: { type: 'string', required: true },
        authorId: { type: 'number', required: true }
      });

      // Register relationships
      Author.hasMany(Article, { foreignKey: 'authorId', as: 'articles' });
      Article.belongsTo(Author, { foreignKey: 'authorId', as: 'author' });
      Author.hasOne(Profile, { foreignKey: 'authorId', as: 'profile' });

      // Seed data
      const a1 = await Author.create({ name: 'Alice' });
      const a2 = await Author.create({ name: 'Bob' });

      await Profile.create({ bio: 'Alice biography', authorId: a1.id });

      const art1 = await Article.create({ title: 'Alice First Post', authorId: a1.id });
      const art2 = await Article.create({ title: 'Alice Second Post', authorId: a1.id });
      const art3 = await Article.create({ title: 'Bob Post', authorId: a2.id });

      // Test Eager Loading (include)
      // 1. HasMany include
      const authorsWithArticles = await Author.query().include('articles').execute();
      const aliceWithArts = authorsWithArticles.find(a => a.id === a1.id);
      assert.strictEqual(aliceWithArts.articles.length, 2);
      assert.strictEqual(aliceWithArts.articles[0].title, 'Alice First Post');
      
      const bobWithArts = authorsWithArticles.find(a => a.id === a2.id);
      assert.strictEqual(bobWithArts.articles.length, 1);
      assert.strictEqual(bobWithArts.articles[0].title, 'Bob Post');

      // 2. BelongsTo include
      const articlesWithAuthor = await Article.query().include('author').execute();
      const art1WithAuth = articlesWithAuthor.find(a => a.id === art1.id);
      assert.strictEqual(art1WithAuth.author.name, 'Alice');

      // 3. HasOne include
      const authorWithProfile = await Author.query().include('profile').execute();
      const a1Profile = authorWithProfile.find(a => a.id === a1.id);
      assert.strictEqual(a1Profile.profile.bio, 'Alice biography');
      const a2Profile = authorWithProfile.find(a => a.id === a2.id);
      assert.strictEqual(a2Profile.profile, null);

      // Test Lazy Loading Helpers (getArticles, getAuthor, getProfile)
      // 1. HasMany lazy loader
      const alice = await Author.findById(a1.id);
      const lazyArticles = await alice.getArticles();
      assert.strictEqual(lazyArticles.length, 2);
      assert.strictEqual(lazyArticles[0].title, 'Alice First Post');

      // 2. BelongsTo lazy loader
      const art3Inst = await Article.findById(art3.id);
      const lazyAuthor = await art3Inst.getAuthor();
      assert.strictEqual(lazyAuthor.name, 'Bob');

      // 3. HasOne lazy loader
      const lazyProfile = await alice.getProfile();
      assert.strictEqual(lazyProfile.bio, 'Alice biography');

      await localOrm.disconnect();
    });
  });
}
