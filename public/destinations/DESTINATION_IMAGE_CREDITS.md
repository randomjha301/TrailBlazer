# Destination image credits

Run `node scripts/download-destination-photos.mjs` from the repository root to download and register the 20 curated destinations. The tool checks the license and attribution for each exact Commons file before saving a WebP. Generated credits and approved aliases live in `src/lib/destinations/bundled-covers.json`. A location with no registered local file uses the illustrated pastel cover. Run with `--list` to see the full candidate list without downloading anything.

| Local WebP path | Photo and source | Author | License |
| --- | --- | --- | --- |
| `jaipur.webp` | [Hawa Mahal front view](https://commons.wikimedia.org/wiki/File:Hawa_mahal_front_view.jpg) | Rahul2388 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `goa.webp` | [Palolem beach](https://commons.wikimedia.org/wiki/File:Palolem_beach.jpg) | Satyajit Nayak | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `agra.webp` | [Taj Mahal at sunrise, Agra](https://commons.wikimedia.org/wiki/File:Taj_Mahal_at_sunrise,_Agra.jpg) | Stephen Lasky | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |

The local delivery format is resized and converted to WebP when installed. The interface crops to fit the thumbnail or banner. Retain the indicated license and attribution when distributing these copies. The current workspace could verify the source licenses but could not retrieve the image files.
