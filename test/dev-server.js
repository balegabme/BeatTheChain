process.env.DEV = '1';
process.env.PORT = '4181';
await import('../server/index.js');
