export default {
  server: {
    fs: { allow: [process.cwd()] },
    proxy: { "/api": "http://127.0.0.1:3000" },
  },
};
