import assert from "node:assert/strict";
import test from "node:test";
import { inspectScoreStructure } from "./inspect-score.mjs";

test("reports explicit meter and measure count from MusicXML", () => {
    const xml = "<score-partwise><part><measure number=\"1\">" +
        "<attributes><time><beats>2</beats><beat-type>4</beat-type></time></attributes>" +
        "<barline location=\"left\"><repeat direction=\"forward\"/></barline></measure>" +
        "<measure number=\"2\"><barline location=\"right\">" +
        "<ending number=\"1\" type=\"stop\">1.</ending><repeat direction=\"backward\" times=\"2\"/>" +
        "</barline></measure></part></score-partwise>";

    assert.deepEqual(inspectScoreStructure(xml), { meter: "2/4", measureCount: 2 });
});

test("leaves the meter empty when MusicXML has no time tag", () => {
    const structure = inspectScoreStructure("<score-partwise><part><measure number=\"1\"/></part></score-partwise>");
    assert.equal(structure.meter, null);
    assert.equal(structure.measureCount, 1);
});
