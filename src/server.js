require('dotenv').config();
const app = require('./app');
const sequelize = require('./config/database');
const port = Number(process.env.PORT || 8090);
async function startServer() {
  try {
    await sequelize.authenticate();
    console.log('Figden PostgreSQL connection established.');
    const server = app.listen(port, () => console.log(`Figden 3D Tools API listening on port ${port}`));
    const shutdown = () => server.close(async () => { await sequelize.close(); process.exit(0); });
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  } catch (error) {
    console.error('Figden backend startup failed:', error.message);
    process.exit(1);
  }
}
startServer();
