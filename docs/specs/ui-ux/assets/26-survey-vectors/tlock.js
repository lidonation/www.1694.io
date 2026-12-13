// CIP-179 sealed-response helper around tlock-js (Drand quicknet).
//   node tlock.js encrypt <round> <plaintext-hex>   -> raw de-armored tlock ciphertext hex
//   node tlock.js decrypt <ciphertext-hex>          -> plaintext hex (fetches the round's beacon)
// Raw bytes are passed to tlock-js as a "binary" string, which it treats as
// already de-armored age data.
const { timelockEncrypt, timelockDecrypt, mainnetClient, Buffer } = require("tlock-js");
const { decodeArmor } = require("tlock-js/age/armor");
const QUICKNET = "52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971";

async function main() {
  const [cmd, a, b] = process.argv.slice(2);
  const client = mainnetClient();
  const info = await client.chain().info();
  if (info.hash !== QUICKNET) throw new Error(`unexpected chain ${info.hash}`);
  if (cmd === "encrypt") {
    const armored = await timelockEncrypt(Number(a), Buffer.from(b, "hex"), client);
    process.stdout.write(Buffer.from(decodeArmor(armored), "binary").toString("hex") + "\n");
  } else if (cmd === "decrypt") {
    const raw = Buffer.from(a, "hex").toString("binary");
    const plain = await timelockDecrypt(raw, client);
    process.stdout.write(Buffer.from(plain).toString("hex") + "\n");
  } else {
    throw new Error("usage: node tlock.js encrypt <round> <hex> | decrypt <hex>");
  }
}
main().catch((e) => { console.error(e.message || e); process.exit(1); });
