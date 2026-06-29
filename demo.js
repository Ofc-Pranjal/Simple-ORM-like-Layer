const { connect, model } = require('./src');

// Helper for nice logs
const logHeader = (text) => console.log(`\n\x1b[36m=== ${text} ===\x1b[0m`);
const logSubHeader = (text) => console.log(`\n\x1b[33m--- ${text} ---\x1b[0m`);
const logSuccess = (text) => console.log(`\x1b[32m✔ ${text}\x1b[0m`);
const logData = (label, data) => console.log(`\x1b[90m${label}:\x1b[0m`, JSON.stringify(data, null, 2));

async function main() {
  logHeader('Simple ORM Showcase Demo');

  logSubHeader('1. Connect to SQLite In-Memory Database');
  await connect({
    adapter: 'sqlite',
    filepath: ':memory:'
  });
  logSuccess('Connected to SQLite!');

  logSubHeader('2. Define Models and Schemas');
  const User = model('User', {
    id: { type: 'number', primary: true },
    name: { type: 'string', required: true },
    email: { type: 'string', unique: true }
  });

  const Post = model('Post', {
    id: { type: 'number', primary: true },
    title: { type: 'string', required: true },
    content: { type: 'string' },
    userId: { type: 'number', required: true }
  });
  logSuccess('User and Post models defined.');

  logSubHeader('3. Setup Relationships');
  // User has many Posts; Post belongs to User
  User.hasMany(Post, { foreignKey: 'userId', as: 'posts' });
  Post.belongsTo(User, { foreignKey: 'userId', as: 'user' });
  logSuccess('Associations defined: User (HasMany Posts), Post (BelongsTo User)');

  logSubHeader('4. Perform CRUD - Create Records');
  const john = await User.create({ name: 'John Doe', email: 'john@example.com' });
  const jane = await User.create({ name: 'Jane Smith', email: 'jane@example.com' });
  
  logSuccess('Users created:');
  logData('John Doe', john.toJSON());
  logData('Jane Smith', jane.toJSON());

  // Create posts for John
  const post1 = await Post.create({
    title: 'Hello World',
    content: 'My first blog post content.',
    userId: john.id
  });
  const post2 = await Post.create({
    title: 'Building an ORM',
    content: 'An elegant query builder makes life easy.',
    userId: john.id
  });

  // Create post for Jane
  const post3 = await Post.create({
    title: 'Native SQLite in Node 22',
    content: 'No external dependencies required!',
    userId: jane.id
  });
  logSuccess('Posts created and linked to users.');

  logSubHeader('5. Perform CRUD - Read / Find');
  const foundUser = await User.findById(john.id);
  logSuccess(`Found user by ID ${john.id}:`);
  logData('User', foundUser.toJSON());

  logSubHeader('6. Chainable Query Builder');
  console.log('Query: Products where title contains "ORM" or user is John...');
  const searchResults = await Post.query()
    .where('title', 'like', '%ORM%')
    .orWhere('userId', john.id)
    .orderBy('title', 'asc')
    .execute();

  logSuccess(`Found ${searchResults.length} posts matching query builder search:`);
  logData('Posts list', searchResults.map(p => p.toJSON()));

  logSubHeader('7. Perform CRUD - Update');
  logData('Before Update (John email)', john.email);
  
  john.email = 'john.doe.updated@example.com';
  await john.save(); // Using Active Record .save()
  
  const refreshedJohn = await User.findById(john.id);
  logSuccess('Updated email via Active Record save():');
  logData('John Doe (refreshed)', refreshedJohn.toJSON());

  logSubHeader('8. Eager Loading (Include Relations)');
  // Retrieve users along with their articles
  const usersWithPosts = await User.query().include('posts').execute();
  logSuccess('Loaded users with their posts eager-loaded:');
  logData('Users with Posts', usersWithPosts.map(u => u.toJSON()));

  logSubHeader('9. Lazy Loading (Relation Getters)');
  const janeInstance = await User.findById(jane.id);
  const janePosts = await janeInstance.getPosts(); // Uses dynamic lazy loader method
  logSuccess(`Lazy loaded posts for ${janeInstance.name}:`);
  logData('Jane\'s Posts', janePosts.map(p => p.toJSON()));

  logSubHeader('10. Perform CRUD - Delete');
  logData('Post count before delete', await Post.query().count());
  
  // Delete one of John's posts
  await post1.destroy(); // Using Active Record instance destroy
  
  logSuccess('Deleted Post 1.');
  logData('Post count after delete', await Post.query().count());

  console.log('\n\x1b[32;1mDemo completed successfully!\x1b[0m\n');
}

main().catch(err => {
  console.error('\x1b[31mError during demo run:\x1b[0m', err);
});
