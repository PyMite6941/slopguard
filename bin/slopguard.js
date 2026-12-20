#!/usr/bin/env node
import { main } from "../src/cli.js";

main().then((code) => { process.exitCode = code; }).catch((err) => {
  console.error(`slopguard: ${err.message}`);
  process.exitCode = 2;
});
