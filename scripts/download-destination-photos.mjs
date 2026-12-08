import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

// Exact Commons file titles keep the importer from substituting a similarly named location.
const destinations = [
  ["delhi", "Delhi", "The India Gate. New Delhi, India.jpg", "India Gate in New Delhi", ["New Delhi", "Delhi India", "India Gate"]],
  ["jaipur", "Jaipur", "Hawa mahal front view.jpg", "The Hawa Mahal in Jaipur", ["Jaipur Rajasthan", "Jaipur India", "Jaipur Rajasthan India", "Hawa Mahal"]],
  ["ajmer", "Ajmer", "Ajmer Sharif Dargah.jpg", "Ajmer Sharif Dargah", ["Ajmer Rajasthan", "Ajmer Sharif"]],
  ["pushkar", "Pushkar", "Puskar Lake.jpg", "Pushkar Lake in Rajasthan", ["Pushkar Rajasthan", "Pushkar Lake"]],
  ["udaipur", "Udaipur", "Udaipur-citypalace.jpg", "City Palace in Udaipur", ["Udaipur Rajasthan"]],
  ["jodhpur", "Jodhpur", "Mehrangarh Fort @ Jodhpur.jpg", "Mehrangarh Fort in Jodhpur", ["Jodhpur Rajasthan", "Mehrangarh Fort"]],
  ["jaisalmer", "Jaisalmer", "JaisalmerFort.jpg", "Jaisalmer Fort in Rajasthan", ["Jaisalmer Rajasthan", "Jaisalmer Fort"]],
  ["agra", "Agra", "Taj Mahal at sunrise, Agra.jpg", "The Taj Mahal at sunrise in Agra", ["Agra India", "Agra Uttar Pradesh", "Agra Uttar Pradesh India", "Taj Mahal"]],
  ["amritsar", "Amritsar", "Golden temple Amritsar 2025.jpg", "The Golden Temple in Amritsar", ["Amritsar Punjab", "Golden Temple"]],
  ["manali", "Manali", "Hadimba Devi Temple, Manali.jpg", "Hadimba Devi Temple in Manali", ["Manali Himachal Pradesh", "Hadimba Devi Temple"]],
  ["shimla", "Shimla", "Christ Church Ridge Shimla.jpg", "Christ Church on the Ridge in Shimla", ["Shimla Himachal Pradesh", "Simla"]],
  ["rishikesh", "Rishikesh", "Rishikesh - Lakshman Jhula.jpg", "Lakshman Jhula in Rishikesh", ["Rishikesh Uttarakhand", "Lakshman Jhula"]],
  ["nainital", "Nainital", "Naini lake, nainital.jpg", "Naini Lake in Nainital", ["Naini Lake", "Nainital Uttarakhand", "Nainital Lake"]],
  ["varanasi", "Varanasi", "Dashashwamedh Ghat's View Varanasi.jpg", "Dashashwamedh Ghat in Varanasi", ["Varanasi Uttar Pradesh", "Banaras", "Benares", "Dashashwamedh Ghat"]],
  ["mumbai", "Mumbai", "The Gateway of India, Mumbai.jpg", "The Gateway of India in Mumbai", ["Mumbai Maharashtra", "Bombay", "Gateway of India"]],
  ["goa", "Goa", "Palolem beach.jpg", "Palolem Beach in South Goa", ["Goa India", "South Goa", "Palolem Beach"]],
  ["bengaluru", "Bengaluru", "Vidhana soudha.jpg", "Vidhana Soudha in Bengaluru", ["Bangalore", "Bengaluru Karnataka", "Vidhana Soudha"]],
  ["hyderabad", "Hyderabad", "Charminar-hyderabad-telangana.jpg", "Charminar in Hyderabad, India", ["Hyderabad Telangana", "Hyderabad India", "Charminar"]],
  ["kolkata", "Kolkata", "Victoria Memorial, Kolkata.jpg", "The Victoria Memorial in Kolkata", ["Kolkata West Bengal", "Calcutta"]],
  ["kochi", "Kochi", "Chinese fishing nets in Kochi, Kerala.jpg", "Chinese fishing nets in Kochi, India", ["Kochi Kerala", "Kochi India", "Cochin", "Fort Kochi"]],
];

const publicDirectory = new URL("../public/destinations/", import.meta.url);
const manifestPath = new URL("../src/lib/destinations/bundled-covers.json", import.meta.url);
const headers = { "User-Agent": "TrailBlazerDestinationPhotos/1.0 (local user-run Wikimedia attribution importer)" };
const limit = 24 * 1024 * 1024;
const allowedWikimediaHosts = [
  "upload.wikimedia.org",
  "thumb.wikimedia.org",
  "commons.wikimedia.org",
];

async function fetchChecked(url, allowedHosts) {
  const hosts = Array.isArray(allowedHosts) ? allowedHosts : [allowedHosts];
  let current = typeof url === "string" && url.startsWith("//") ? `https:${url}` : url;

  for (let redirects = 0; redirects < 5; redirects += 1) {
    const parsed = new URL(current);
    if (
      parsed.protocol !== "https:" ||
      !hosts.includes(parsed.hostname) ||
      parsed.port ||
      parsed.username ||
      parsed.password
    ) {
      throw new Error(`Unexpected Wikimedia download address: ${parsed.hostname}`);
    }

    const response = await fetch(parsed, {
      headers,
      signal: AbortSignal.timeout(30_000),
      redirect: "manual",
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) throw new Error(`Wikimedia returned HTTP ${response.status} without a redirect location`);
      current = new URL(location, parsed).toString();
      continue;
    }

    if (!response.ok) throw new Error(`Wikimedia returned HTTP ${response.status}`);
    return response;
  }

  throw new Error("Too many Wikimedia redirects");
}

function plainText(value = "") {
  if (typeof value !== "string") return "";
  const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return value.replace(/<[^>]*>/g, " ").replace(/&(amp|lt|gt|quot|apos|nbsp|#\d+|#x[\da-f]+);/gi, (match, name) => {
    if (name[0] !== "#") return entities[name.toLowerCase()] ?? match;
    const code = /^#x/i.test(name) ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
  }).replace(/\s+/g, " ").trim();
}

async function lookupPhoto(title) {
  const query = new URL("https://commons.wikimedia.org/w/api.php");
  query.search = new URLSearchParams({ action: "query", titles: `File:${title}`, prop: "imageinfo",
    iiprop: "url|mime|size|extmetadata", iiurlwidth: "1280", format: "json", formatversion: "2" }).toString();
  const response = await fetchChecked(query, "commons.wikimedia.org");
  const body = await response.json();
  const info = body.query?.pages?.[0]?.imageinfo?.[0];
  if (!info || !["image/jpeg", "image/png", "image/webp"].includes(info.mime)) throw new Error("No supported photo found for the exact file title");

  const meta = info.extmetadata ?? {};
  const license = meta.LicenseUrl?.value?.replace(/^http:/, "https:");
  const author = plainText(meta.Attribution?.value) || plainText(meta.Artist?.value);
  const restriction = plainText(meta.Restrictions?.value);
  if (!/^https:\/\/creativecommons\.org\/(?:licenses\/by(?:-sa)?\/(?:2\.0|2\.5|3\.0|4\.0)(?:\/[a-z]{2})?|publicdomain\/zero\/1\.0)\/?$/.test(license ?? "") || !author || restriction) {
    throw new Error("Redistribution license or attribution could not be verified");
  }
  if (!info.thumburl && (!info.size || info.size > limit)) throw new Error("No preview available within the download limit");
  return { download: info.thumburl ?? info.url, author, license, licenseLabel: plainText(meta.LicenseShortName?.value) || "Creative Commons" };
}

async function hasFile(path) {
  try { await access(path); return true; }
  catch (error) { if (error.code === "ENOENT") return false; throw error; }
}

async function main() {
  if (process.argv.includes("--list")) {
    console.log(destinations.map(([, name, title]) => `${name}: ${title}`).join("\n"));
    return;
  }
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  await mkdir(publicDirectory, { recursive: true });
  let failed = 0;
  for (const [id, name, title, alt, aliases] of destinations) {
    const imagePath = new URL(`${id}.webp`, publicDirectory);
    try {
      if (await hasFile(imagePath)) {
        if (!manifest[id]) throw new Error(`Unregistered local file ${id}.webp exists. Move it aside before importing.`);
        console.log(`Kept ${name}`);
        continue;
      }
      delete manifest[id];
      const photo = await lookupPhoto(title);
      const response = await fetchChecked(photo.download, allowedWikimediaHosts);
      if (Number(response.headers.get("content-length")) > limit) throw new Error("Image exceeds the download limit");
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length > limit) throw new Error("Image exceeds the download limit");
      const webp = await sharp(bytes).rotate().resize({ width: 1280, height: 850, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
      const entry = { src: `/destinations/${id}.webp`, alt, author: photo.author, license: photo.license, licenseLabel: photo.licenseLabel,
        source: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(title.replaceAll(" ", "_"))}`, aliases: [name, ...aliases] };
      await writeFile(imagePath, webp, { flag: "wx" });
      manifest[id] = entry;
      console.log(`Added ${name} (${Math.ceil(webp.length / 1024)} KB)`);
    } catch (error) {
      failed += 1;
      console.error(`${name}: ${error.message}`);
      if (error.name === "TimeoutError" || error.message === "fetch failed" || error.message === "Wikimedia returned HTTP 429") {
        console.error("Download interrupted. Run the same command again when Wikimedia is reachable.");
        break;
      }
    }
  }
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Registered ${Object.keys(manifest).length} destination photos in ${fileURLToPath(manifestPath)}.`);
  if (failed) process.exitCode = 1;
}

await main();