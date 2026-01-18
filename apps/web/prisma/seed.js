async function main() {
  await import("dotenv/config");
  await import("./seed.mjs");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
