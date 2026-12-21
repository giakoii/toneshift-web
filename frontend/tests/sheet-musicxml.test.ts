import assert from "node:assert/strict";
import test from "node:test";
import { strToU8, Zip, ZipDeflate, zipSync } from "fflate";
import { parseMusicXml, readSheetScore } from "@/lib/sheet/musicxml";

const score = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
  <work><work-title>Duet &amp; Reprise</work-title></work>
  <part-list>
    <score-part id="P1"><part-name>Piano</part-name></score-part>
    <score-part id="P2"><part-name>Viola</part-name></score-part>
  </part-list>
  <part id="P1">
    <measure number="0">
      <attributes><divisions>2</divisions><key><fifths>-3</fifths><mode>major</mode></key><staves>2</staves></attributes>
      <note><pitch><step>E</step><alter>-1</alter><octave>4</octave></pitch><duration>2</duration><voice>1</voice><staff>1</staff></note>
      <note><chord/><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice><staff>1</staff></note>
      <note><chord/><pitch><step>B</step><alter>-1</alter><octave>3</octave></pitch><duration>1</duration><voice>1</voice><staff>2</staff></note>
      <note><rest/><duration>2</duration><voice>1</voice><staff>1</staff></note>
      <backup><duration>4</duration></backup>
      <forward><duration>1</duration><voice>2</voice><staff>2</staff></forward>
      <note><pitch><step>C</step><alter>1</alter><octave>3</octave></pitch><duration>3</duration><voice>2</voice><staff>2</staff></note>
    </measure>
    <measure number="1"><note><rest measure="yes"/><duration>8</duration></note></measure>
  </part>
  <part id="P2">
    <measure number="0">
      <attributes><divisions>4</divisions><key><fifths>-2</fifths><mode>minor</mode></key></attributes>
      <note><grace/><pitch><step>D</step><octave>4</octave></pitch></note>
      <note><pitch><step>F</step><octave>4</octave></pitch><duration>2</duration></note>
    </measure>
  </part>
</score-partwise>`;

function arrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return Uint8Array.from(bytes).buffer;
}

function archive(path: string, musicXml = score, mediaType = "application/vnd.recordare.musicxml+xml") {
  return zipSync({
    "wrong.xml": strToU8("<wrong/>"),
    "META-INF/container.xml": strToU8(`<container><rootfiles><rootfile full-path="${path}" media-type="${mediaType}"/></rootfiles></container>`),
    ...(musicXml ? { [path]: strToU8(musicXml) } : {}),
  });
}

test("reads written pitches, tonal keys, chords, and independent voices and divisions", () => {
  const result = parseMusicXml(score);
  assert.equal(result.title, "Duet & Reprise");
  assert.deepEqual(result.parts.map(({ id, name }) => ({ id, name })), [
    { id: "P1", name: "Piano" },
    { id: "P2", name: "Viola" },
  ]);
  const [pickup, fullMeasure] = result.parts[0].measures;
  assert.equal(pickup.number, "0");
  assert.deepEqual(pickup.key, { fifths: -3, mode: "major" });
  assert.deepEqual(pickup.events.map(({ staff, voice, onset, duration, pitches }) =>
    ({ staff, voice, onset, duration, pitches })), [
    { staff: "1", voice: "1", onset: 0, duration: 1, pitches: [{ step: "E", alter: -1, octave: 4 }, { step: "G", alter: 0, octave: 4 }] },
    { staff: "2", voice: "1", onset: 0, duration: 0.5, pitches: [{ step: "B", alter: -1, octave: 3 }] },
    { staff: "2", voice: "2", onset: 0.5, duration: 1.5, pitches: [{ step: "C", alter: 1, octave: 3 }] },
    { staff: "1", voice: "1", onset: 1, duration: 1, pitches: [] },
  ]);
  assert.equal(new Set(pickup.events.map(({ id }) => id)).size, 4);
  assert.equal(fullMeasure.key, undefined);
  assert.equal(fullMeasure.events[0].duration, 4);
  const viola = result.parts[1].measures[0];
  assert.deepEqual(viola.key, { fifths: -2, mode: "minor" });
  assert.deepEqual(viola.events.map(({ onset, duration }) => ({ onset, duration })), [
    { onset: 0, duration: 0 },
    { onset: 0, duration: 0.5 },
  ]);
});

test("keeps event IDs compact and bounds source text before exposing it", () => {
  const longPartId = "P".repeat(128);
  const result = parseMusicXml(score.replaceAll('id="P1"', `id="${longPartId}"`));
  const part = result.parts[0];
  assert.equal(part.id, longPartId);
  const eventIds = part.measures.flatMap(({ events }) => events.map(({ id }) => id));
  assert.equal(new Set(eventIds).size, eventIds.length);
  assert.ok(eventIds.every((id) => /^\d+:\d+$/.test(id)));

  const oversized = "X".repeat(1024);
  const examples = [
    [score.replace('id="P1"', `id="${oversized}"`), /Mã phần nhạc vượt quá/],
    [score.replace("Duet &amp; Reprise", oversized), /Tên bản nhạc vượt quá/],
    [score.replace("<part-name>Piano", `<part-name>${oversized}`), /Tên phần nhạc vượt quá/],
    [score.replace('number="0"', `number="${oversized}"`), /Số ô nhịp vượt quá/],
    [score.replace("<voice>1", `<voice>${oversized}`), /Mã bè nhạc vượt quá/],
    [score.replace("<staff>1", `<staff>${oversized}`), /Số khuông nhạc vượt quá/],
  ] as const;
  for (const [source, expected] of examples) {
    assert.throws(() => parseMusicXml(source), (error) =>
      error instanceof Error && expected.test(error.message) && !error.message.includes(oversized));
  }
});

test("reads the work title or movement title and leaves missing titles empty", () => {
  const title = "<work><work-title>Duet &amp; Reprise</work-title></work>";
  const movement = "<movement-title>Thuyền Hoa</movement-title>";
  assert.equal(parseMusicXml(score.replace(title, title + movement)).title, "Duet & Reprise");
  assert.equal(parseMusicXml(score.replace(title, movement)).title, "Thuyền Hoa");
  assert.equal(parseMusicXml(score.replace(title, "")).title, "");
});

test("organizes timewise MusicXML into independent part timelines", () => {
  const result = parseMusicXml(`<score-timewise xmlns="http://www.musicxml.org/ns/musicxml">
    <part-list><score-part id="A"><part-name>Flute</part-name></score-part><score-part id="B"><part-name>Oboe</part-name></score-part></part-list>
    <measure number="3">
      <part id="B"><attributes><divisions>2</divisions><time><beats>1</beats><beat-type>4</beat-type></time></attributes><note><rest/><duration>2</duration></note></part>
      <part id="A"><attributes><divisions>4</divisions></attributes><note><rest/><duration>2</duration></note></part>
    </measure>
    <measure number="4"><part id="A"><note><rest/><duration>3</duration></note></part></measure>
  </score-timewise>`);
  assert.deepEqual(result.parts.map((part) => [part.name, part.measures.map((measure) =>
    [measure.number, measure.events.map(({ duration }) => duration)])]), [
    ["Flute", [["3", [0.5]], ["4", [0.75]]]],
    ["Oboe", [["3", [1]], ["4", []]]],
  ]);
  assert.deepEqual(result.parts.map((part) => part.measures.map(({ playbackBeats }) => playbackBeats)), [
    [0.5, 0.75],
    [1, 1],
  ]);
});

test("keeps pickups short and uses inherited meter for implied and completely empty rests", () => {
  const note = "<note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration></note>";
  const rest = "<note><rest/><duration>2</duration></note>";
  const { parts: [{ measures }] } = parseMusicXml(`<score-partwise><part id="P1">
    <measure number="1"><attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>${note}</measure>
    <measure number="2">${note}${rest}</measure>
    <measure number="3"/>
    <measure number="4"><attributes><time><beats>3+2</beats><beat-type>8</beat-type></time></attributes>${note}</measure>
    <measure number="5" implicit="yes">${note}</measure>
    <measure number="6"/>
    <measure number="7"><attributes><time><senza-misura/></time></attributes>${note}</measure>
    <measure number="8"/>
  </part></score-partwise>`);

  assert.deepEqual(measures.map(({ playbackBeats }) => playbackBeats), [1, 4, 4, 2.5, 1, 2.5, 1, undefined]);
  assert.deepEqual(measures[1].events.map(({ onset, duration, pitches }) => [onset, duration, pitches.length]), [
    [0, 1, 1],
    [1, 1, 0],
  ]);
  assert.deepEqual(measures[2].events, []);
});

test("respects an explicitly regular first measure with trailing silence", () => {
  const { parts: [{ measures }] } = parseMusicXml(`<score-partwise><part id="P1">
    <measure number="1" implicit="no">
      <attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration></note>
    </measure>
  </part></score-partwise>`);
  assert.equal(measures[0].playbackBeats, 4);
});

test("retains the furthest forward or rest without assuming a meter", () => {
  const { parts: [{ measures }] } = parseMusicXml(`<score-partwise><part id="P1">
    <measure number="1">
      <attributes><divisions>2</divisions></attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration></note>
      <forward><duration>6</duration></forward>
      <backup><duration>8</duration></backup>
      <note><rest/><duration>2</duration><voice>2</voice></note>
    </measure>
    <measure number="2"><note><rest/><duration>3</duration></note></measure>
    <measure number="3"><forward><duration>5</duration></forward></measure>
  </part></score-partwise>`);

  assert.deepEqual(measures.map(({ playbackBeats }) => playbackBeats), [4, 1.5, 2.5]);
  assert.deepEqual(measures[2].events, []);
});

test("reads sounding and notation ties for individual chord pitches", () => {
  const { parts: [{ measures }] } = parseMusicXml(`<score-partwise><part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions></attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><tie type="start"/>
        <notations><tied type="start"/><tied type="stop"/></notations></note>
      <note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration>
        <notations><tied type="let-ring"/></notations></note>
    </measure>
    <measure number="2">
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><tie type="stop"/><tie type="start"/></note>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><notations><tied type="continue"/></notations></note>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><notations><tied type="stop"/></notations></note>
    </measure>
  </part></score-partwise>`);

  assert.deepEqual(measures[0].events[0].pitches, [
    { step: "C", alter: 0, octave: 4, tie: "start" },
    { step: "E", alter: 0, octave: 4 },
  ]);
  assert.deepEqual(measures[1].events.map(({ pitches }) => pitches[0].tie), ["continue", "continue", "stop"]);
});

test("sniffs plain and compressed input and follows the MXL rootfile path", async () => {
  assert.deepEqual(await readSheetScore(arrayBuffer(strToU8(score))), parseMusicXml(score));
  assert.deepEqual(await readSheetScore(arrayBuffer(archive("scores/duet.musicxml"))), parseMusicXml(score));
  const utf16 = Buffer.from(`\uFEFF${score.replace('encoding="UTF-8"', 'encoding="UTF-16"')}`, "utf16le");
  assert.deepEqual(await readSheetScore(arrayBuffer(utf16)), parseMusicXml(score));
});

test("reads MXL archives created with streaming ZIP data descriptors", async () => {
  const chunks: Uint8Array[] = [];
  const zip = new Zip((error, chunk) => {
    if (error) throw error;
    chunks.push(chunk);
  });
  const manifest = new ZipDeflate("META-INF/container.xml");
  zip.add(manifest);
  manifest.push(strToU8('<container><rootfiles><rootfile full-path="score.xml"/></rootfiles></container>'), true);
  const entry = new ZipDeflate("score.xml");
  zip.add(entry);
  entry.push(strToU8(score), true);
  zip.end();
  assert.deepEqual(await readSheetScore(arrayBuffer(Buffer.concat(chunks))), parseMusicXml(score));
});

test("rejects DTD entity declarations, malformed XML, and unsupported score data", () => {
  const entityDtd = '<!DOCTYPE score-partwise [<!ENTITY injected SYSTEM "file:///secret">]>';
  assert.throws(() => parseMusicXml(`${entityDtd}<score-partwise/>`), /DOCTYPE hoặc thực thể XML/i);
  assert.throws(() => parseMusicXml(score.replace("Duet &amp; Reprise", "&injected;")), /XML không hợp lệ/i);
  assert.throws(() => parseMusicXml("<score-partwise><part></score-partwise>"), /XML không hợp lệ/i);
  assert.throws(() => parseMusicXml("<html/>"), /không chứa bản nhạc MusicXML/i);
  assert.throws(() => parseMusicXml(score.replace("<backup><duration>4", "<backup><duration>5")), /Piano, ô nhịp 0.*backup/i);
  assert.throws(() => parseMusicXml(score.replace("<alter>-1", "<alter>-0.5")), /Piano, ô nhịp 0.*vi cung/i);
  assert.throws(() => parseMusicXml(score.replace("<alter>-1", "<alter>999999999999")), /Piano, ô nhịp 0.*ba nửa cung/i);
});

test("rejects missing archive entries and oversized decompressed input", async () => {
  await assert.rejects(readSheetScore(arrayBuffer(zipSync({ "link.xml": strToU8(score) }))), /thiếu mục META-INF\/container.xml/i);
  await assert.rejects(readSheetScore(arrayBuffer(archive("missing.xml", ""))), /thiếu mục missing.xml/i);
  const oversized = archive("large.xml", "a".repeat(8 * 1024 * 1024 + 1));
  await assert.rejects(readSheetScore(arrayBuffer(oversized)), /large.xml.*giới hạn dung lượng giải nén/i);

  const forged = new DataView(oversized.buffer);
  let entry = 0;
  for (let index = 0; index < 2; index++) {
    assert.equal(forged.getUint32(entry, true), 0x04034b50);
    entry += 30 + forged.getUint16(entry + 26, true) + forged.getUint16(entry + 28, true) + forged.getUint32(entry + 18, true);
  }
  assert.equal(forged.getUint32(entry, true), 0x04034b50);
  forged.setUint32(entry + 22, 100, true);
  await assert.rejects(readSheetScore(arrayBuffer(oversized)), /large.xml.*giới hạn dung lượng giải nén/i);
});

test("keeps repeat bounds, ending passes and inherited time signatures", () => {
  const rest = "<note><rest/><duration>4</duration></note>";
  const { parts: [{ measures }] } = parseMusicXml(`<score-partwise><part id="P1">
    <measure number="0" implicit="yes">
      <attributes><divisions>4</divisions><time><beats>2</beats><beat-type>4</beat-type></time></attributes>
      ${rest}
      <barline location="right"><repeat direction="forward"/></barline>
    </measure>
    <measure number="1">${rest}${rest}</measure>
    <measure number="2"><barline location="left"><ending number="1, 2" type="start"/></barline>${rest}</measure>
    <measure number="3">${rest}<barline><ending number="1, 2" type="stop"/><repeat direction="backward" times="3"/></barline></measure>
    <measure number="4"><barline location="left"><ending number="3" type="start"/></barline>
      <attributes><time><beats>2</beats><beat-type>4</beat-type><beats>3</beats><beat-type>8</beat-type></time></attributes>
      ${rest}<barline><ending number="3" type="discontinue"/></barline>
    </measure>
    <measure number="5"><attributes><time><senza-misura/></time></attributes>${rest}</measure>
  </part></score-partwise>`);
  assert.deepEqual(measures.map(({ timeSignature }) => timeSignature),
    [2, 2, 2, 2, 7, 0].map((beats) => beats ? { beats, beatType: beats === 7 ? 8 : 4 } : undefined));
  assert.deepEqual(measures.map(({ ending }) => ending), [undefined, undefined, [1, 2], [1, 2], [3], undefined]);
  assert.equal(measures[0].isPickup, true);
  assert.equal(measures[0].playbackBeats, 1);
  assert.equal(measures[1].repeatStart, true);
  assert.equal(measures[3].repeatEnd, 3);
  assert.equal(measures[5].isUnmetered, true);
});

test("keeps omitted repeat counts and exposes marks that need correction", () => {
  const { parts: [{ measures }] } = parseMusicXml(`<score-partwise><part id="P1">
    <measure number="1"><barline><repeat direction="backward"/></barline></measure>
    <measure number="2"><barline location="middle"><repeat direction="forward"/></barline></measure>
    <measure number="3"><barline><repeat direction="backward" times="10000"/></barline></measure>
  </part></score-partwise>`);
  assert.equal(measures[0].repeatEnd, 2);
  assert.equal(measures[1].structureWarning, true);
  assert.equal(measures[2].structureWarning, true);
});

test("reads repeat and ending barlines inside timewise parts", () => {
  const { parts: [{ measures }] } = parseMusicXml(`<score-timewise>
    <measure number="1"><part id="P1"><barline location="left"><repeat direction="forward"/></barline></part></measure>
    <measure number="2"><part id="P1">
      <barline location="left"><ending number="1" type="start"/></barline>
      <barline><ending number="1" type="stop"/><repeat direction="backward"/></barline>
    </part></measure>
    <measure number="3"><part id="P1">
      <barline location="left"><ending number="2" type="start"/></barline>
      <barline><ending number="2" type="discontinue"/></barline>
    </part></measure>
  </score-timewise>`);
  assert.deepEqual(measures.map(({ repeatStart, repeatEnd, ending }) => [repeatStart, repeatEnd, ending]), [
    [true, undefined, undefined], [undefined, 2, [1]], [undefined, undefined, [2]],
  ]);
});
