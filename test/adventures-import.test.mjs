import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import {
  parseImportFile, parseKml, parseGeoJson, parseCsv, coordsFromMapsUrl, buildStoredZip, extractKmlFromKmz,
} from "../lib/adventures-import.js";

const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <Placemark>
      <name>Old Faithful</name>
      <description>Yellowstone geyser</description>
      <Point><coordinates>-110.8281,44.4605,0</coordinates></Point>
    </Placemark>
    <Placemark>
      <name>Grand Prismatic Spring</name>
      <Point><coordinates>-110.8382,44.5251,0</coordinates></Point>
    </Placemark>
  </Document>
</kml>`;

test("KML placemarks become lat/lng pins", () => {
  const pins = parseKml(kml);
  assert.equal(pins.length, 2);
  assert.equal(pins[0].name, "Old Faithful");
  assert.equal(pins[0].lat, 44.4605);
  assert.equal(pins[0].lng, -110.8281);
  assert.match(pins[0].note, /Yellowstone/);
});

test("KMZ stored zip extracts the KML document", () => {
  const kmz = buildStoredZip("doc.kml", kml);
  const extracted = extractKmlFromKmz(kmz);
  assert.match(extracted, /Old Faithful/);
  const parsed = parseImportFile({ filename: "saved.kmz", buffer: kmz });
  assert.equal(parsed.format, "kmz");
  assert.equal(parsed.count, 2);
});

test("KMZ deflated zip extracts the KML document", () => {
  const name = Buffer.from("doc.kml");
  const data = Buffer.from(kml);
  const compressed = deflateRawSync(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  const kmz = Buffer.concat([local, name, compressed]);
  const parsed = parseImportFile({ filename: "trip.kmz", buffer: kmz });
  assert.equal(parsed.count, 2);
  assert.equal(parsed.pins[1].name, "Grand Prismatic Spring");
});

test("Google Takeout GeoJSON points are imported", () => {
  const geo = {
    type: "FeatureCollection",
    features: [
      { type: "Feature", geometry: { type: "Point", coordinates: [-66.1057, 18.4655] }, properties: { name: "San Juan", description: "Old city" } },
    ],
  };
  const pins = parseGeoJson(JSON.stringify(geo));
  assert.equal(pins[0].name, "San Juan");
  assert.equal(pins[0].lat, 18.4655);
  assert.equal(pins[0].lng, -66.1057);
});

test("CSV with lat/lng and Google Maps URLs both work", () => {
  const csv = `Title,Note,URL,Comment
Kyoto,Temples,"https://www.google.com/maps/place/Kyoto/@35.0116,135.7681,12z",
Reykjavik,Harbor,,
`;
  const withCoords = parseCsv(`name,latitude,longitude
Queenstown,-45.0312,168.6626
`);
  assert.equal(withCoords[0].lat, -45.0312);
  const fromUrl = parseCsv(csv);
  assert.equal(fromUrl[0].name, "Kyoto");
  assert.equal(fromUrl[0].lat, 35.0116);
  assert.equal(fromUrl[0].lng, 135.7681);
  assert.equal(coordsFromMapsUrl("https://maps.google.com/?q=64.1466,-21.9426").lat, 64.1466);
});

test("duplicate pins are collapsed", () => {
  const parsed = parseImportFile({ filename: "places.kml", text: kml + kml });
  assert.equal(parsed.count, 2);
});
