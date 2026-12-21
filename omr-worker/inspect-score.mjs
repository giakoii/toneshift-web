const XML_LIMIT = 4 * 1024 * 1024;

/* Report only structure that Audiveris explicitly wrote to MusicXML. */
export function inspectScoreStructure(input) {
    const xml = Buffer.isBuffer(input) ? input.toString("utf8") : String(input);
    if (Buffer.byteLength(xml, "utf8") > XML_LIMIT) throw new Error("MusicXML exceeds the inspection limit.");

    const time = /<time\b[^>]*>[\s\S]*?<beats>\s*([^<]+?)\s*<\/beats>[\s\S]*?<beat-type>\s*([^<]+?)\s*<\/beat-type>[\s\S]*?<\/time>/i.exec(xml);
    const timeSignature = time ? time[1] + "/" + time[2] : "";
    const measureCount = (xml.match(/<measure\b/gi) ?? []).length;

    return { meter: timeSignature || null, measureCount };
}
