process.env.DEV = '1';
process.env.PORT = '4181';
await import('../../src/server/index.js');
