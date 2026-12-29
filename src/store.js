// Small settings in the browser's storage. The page works without them, so blocked storage is ignored.
export function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}
export function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage blocked */
  }
}
export function clear(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* storage blocked */
  }
}
