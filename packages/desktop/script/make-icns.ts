#!/usr/bin/env bun
// Generates an Apple .icns from the PNG set in an icons directory, so the mac icon
// no longer needs the mac-only Image2Icon step from icons/README.md.
//
// Usage: bun script/make-icns.ts [icons-dir]   (default: ../icons/awmate)
//
// The ICNS format is a flat list of chunks: a 4-byte OSType, a 4-byte big-endian
// length that includes the chunk header itself, then the payload. Every type we
// emit (ic07 and newer) stores its image as a plain PNG file's bytes.
//
// Assembled with explicit offsets into one Uint8Array: Bun 1.4.4's Buffer.concat
// dropped the first 8 bytes of large input chunks (run 44307741710's sibling bug).

import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"

const dir = path.resolve(import.meta.dir, "..", process.argv[2] ?? "icons/awmate")

// OSType -> pixel size. macOS reads the retina types (ic11..ic14) for scaled
// contexts and the standard types (ic07..ic09) for the rest; emitting both at
// the same size is what icon tools normally do.
const types = [
  ["ic11", 32],
  ["ic12", 64],
  ["ic07", 128],
  ["ic13", 256],
  ["ic08", 256],
  ["ic14", 512],
  ["ic09", 512],
] as const

// The committed brand set. The header check keeps this honest if a file is
// ever re-exported at a different size than its name says.
const sources = [
  "32x32.png",
  "64x64.png",
  "128x128.png",
  "128x128@2x.png",
  "icon.png",
] as const

const bySize = new Map<number, Uint8Array>()

for (const file of sources) {
  const png = await readFile(path.join(dir, file))
  const size = png.readUInt32BE(16)
  const match = file.match(/^(\d+)x\1/)
  // `icon.png` carries no size in its name; it is the largest source by convention.
  if (match && Number(match[1]) * (file.includes("@2x") ? 2 : 1) !== size)
    throw new Error(`${file} is ${size}px, which does not match its name`)
  if (!match && file !== "icon.png") throw new Error(`Unexpected source file: ${file}`)
  bySize.set(size, png)
}

const missing = [...new Set(types.map(([, size]) => size))].filter((size) => !bySize.has(size))
if (missing.length > 0) throw new Error(`${dir} is missing PNG sizes: ${missing.join(", ")}`)

const images = types.map(([type, size]) => [type, bySize.get(size)!] as const)
const total = 8 + images.reduce((sum, [, data]) => sum + 8 + data.length, 0)

const icns = new Uint8Array(total)
const view = new DataView(icns.buffer)
icns.set([0x69, 0x63, 0x6e, 0x73]) // "icns"
view.setUint32(4, total)

let offset = 8
for (const [type, data] of images) {
  for (let i = 0; i < 4; i++) icns[offset + i] = type.charCodeAt(i)
  view.setUint32(offset + 4, 8 + data.length)
  icns.set(data, offset + 8)
  offset += 8 + data.length
}

const out = path.join(dir, "icon.icns")
await writeFile(out, icns)
console.log(`Wrote ${out} (${total} bytes, ${types.length} sizes)`)
