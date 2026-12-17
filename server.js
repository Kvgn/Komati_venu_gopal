"use strict";

const { createApp } = require("./src/app");

const { app, store } = createApp();
const port =
  process.env.PORT !== undefined && process.env.PORT !== ""
    ? Number(process.env.PORT)
    : 3000;

const server = app.listen(port, () => {
  console.log(`Portfolio CMS server running at http://localhost:${port} (${store.mode} mode)`);
});

module.exports = { app, server, store };
