"""Verify one published SAR measurement and compare it with an ideal quantizer.

The source workbook is read in memory and is not copied into the repository.
Pass a workbook and LICENSE path for a completely offline replay, or no paths
to fetch the two pinned public files.
"""
from __future__ import annotations

import hashlib
import io
import json
from pathlib import Path
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

WORKBOOK_URL = "https://github.com/bmurmann/ADC-survey/raw/refs/heads/main/xls/ADCsurvey_latest.xlsx"
WORKBOOK_SHA256 = "e0a9ed06a7566110957c7ad8a845d3fd29300ccafc26fb004ac62b5c6a2a3bdf"
LICENSE_URL = "https://raw.githubusercontent.com/bmurmann/ADC-survey/main/LICENSE"
LICENSE_SHA256 = "035620273bda64daf762d1f524f8d69e517877fcb986ee4f308b2c5f3b8bb83c"
ACCESSED = "2026-12-25"

MAIN_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"


def fetch(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "BitForge evidence verifier/1"})
    with urllib.request.urlopen(request, timeout=45) as response:
        return response.read()


def verified(data: bytes, expected: str, label: str) -> bytes:
    actual = hashlib.sha256(data).hexdigest()
    if actual != expected:
        raise ValueError(f"{label} SHA-256 mismatch: {actual}")
    return data


def cell_column(reference: str) -> int:
    letters = re.match(r"[A-Z]+", reference)
    if not letters:
        raise ValueError(f"Invalid cell reference: {reference}")
    value = 0
    for char in letters.group():
        value = value * 26 + ord(char) - 64
    return value - 1


def strings(archive: zipfile.ZipFile) -> list[str]:
    root = ET.fromstring(archive.read("xl/sharedStrings.xml"))
    return ["".join(node.text or "" for node in item.iter(f"{{{MAIN_NS}}}t"))
            for item in root.findall(f"{{{MAIN_NS}}}si")]


def sheet_path(archive: zipfile.ZipFile, name: str) -> str:
    workbook = ET.fromstring(archive.read("xl/workbook.xml"))
    sheet = next((node for node in workbook.iter(f"{{{MAIN_NS}}}sheet") if node.get("name") == name), None)
    if sheet is None:
        raise ValueError(f"Missing worksheet: {name}")
    relation_id = sheet.get(f"{{{REL_NS}}}id")
    relations = ET.fromstring(archive.read("xl/_rels/workbook.xml.rels"))
    relation = next((node for node in relations.findall(f"{{{PKG_REL_NS}}}Relationship")
                     if node.get("Id") == relation_id), None)
    if relation is None:
        raise ValueError(f"Missing worksheet relation: {name}")
    target = relation.get("Target")
    if not target or target.startswith("/") or ".." in Path(target).parts:
        raise ValueError(f"Unsafe worksheet target: {target}")
    return "xl/" + target


def rows(data: bytes, sheet_name: str) -> list[list[object | None]]:
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        shared = strings(archive)
        root = ET.fromstring(archive.read(sheet_path(archive, sheet_name)))
    result: list[list[object | None]] = []
    for row in root.iter(f"{{{MAIN_NS}}}row"):
        values: list[object | None] = []
        for cell in row.findall(f"{{{MAIN_NS}}}c"):
            column = cell_column(cell.get("r", ""))
            while len(values) <= column:
                values.append(None)
            value_node = cell.find(f"{{{MAIN_NS}}}v")
            inline = cell.find(f"{{{MAIN_NS}}}is")
            if cell.get("t") == "inlineStr" and inline is not None:
                value = "".join(node.text or "" for node in inline.iter(f"{{{MAIN_NS}}}t"))
            elif value_node is None or value_node.text is None:
                value: object | None = None
            elif cell.get("t") == "s":
                value = shared[int(value_node.text)]
            elif cell.get("t") == "str":
                value = value_node.text
            elif cell.get("t") == "b":
                value = value_node.text == "1"
            else:
                number = float(value_node.text)
                value = int(number) if number.is_integer() else number
            values[column] = value
        result.append(values)
    return result


def analyze(workbook: bytes, license_text: bytes) -> dict[str, object]:
    verified(workbook, WORKBOOK_SHA256, "Workbook")
    verified(license_text, LICENSE_SHA256, "License")
    if not license_text.startswith(b"BSD 3-Clause License\n\nCopyright (c) 2022, Boris Murmann"):
        raise ValueError("Unexpected license text")

    table = rows(workbook, "ISSCC")
    header = table[0]
    required = ["YEAR", "ID", "ARCHITECTURE", "TITLE", "ABSTRACT", "DOI", "LINK",
                "fin_hf [Hz]", "SNDR_hf [dB]", "fs [Hz]"]
    positions = {}
    for field in required:
        if header.count(field) != 1:
            raise ValueError(f"Expected exactly one column: {field}")
        positions[field] = header.index(field)
    matches = [row for row in table[1:]
               if len(row) > positions["ID"] and row[positions["YEAR"]] == 2010 and row[positions["ID"]] == 21.2]
    if len(matches) != 1:
        raise ValueError("Expected exactly one ISSCC 2010 / 21.2 row")
    source = {field: matches[0][index] for field, index in positions.items()}
    title = "A 12b 22.5/45MS/s 3.0mW 0.059mm² CMOS SAR ADC Achieving Over 90dB SFDR"
    if source["ARCHITECTURE"] != "SAR" or source["TITLE"] != title:
        raise ValueError("Survey row identity changed")
    if source["DOI"] != "10.1109/ISSCC.2010.5433830" or source["LINK"] != "https://doi.org/10.1109/ISSCC.2010.5433830":
        raise ValueError("Survey publication identity changed")
    abstract = source["ABSTRACT"]
    if not isinstance(abstract, str):
        raise ValueError("Survey abstract is missing")
    peak = re.findall(r"prototype measures a ([0-9]+(?:\.[0-9]+)?)dB peak SNDR", abstract)
    if peak != ["71.1"]:
        raise ValueError("Measured peak SNDR statement changed")
    if source["fin_hf [Hz]"] != 22_500_000 or source["SNDR_hf [dB]"] != 67.09 or source["fs [Hz]"] != 45_000_000:
        raise ValueError("Survey operating fields changed")

    bits = 12
    measured_peak_sndr_db = float(peak[0])
    ideal_full_scale_sine_snr_db = 6.02 * bits + 1.76
    enob_from_peak_sndr = (measured_peak_sndr_db - 1.76) / 6.02
    return {
        "format": "bitforge.public-spec-comparison.v1",
        "source": {
            "title": "Boris Murmann ADC Performance Survey 1997-2026",
            "workbookUrl": WORKBOOK_URL,
            "workbookSha256": WORKBOOK_SHA256,
            "license": "BSD-3-Clause",
            "licenseUrl": LICENSE_URL,
            "licenseSha256": LICENSE_SHA256,
            "accessed": ACCESSED,
            "sheet": "ISSCC",
            "row": {"YEAR": 2010, "ID": 21.2},
            "doi": source["DOI"],
        },
        "publishedMeasurement": {
            "architecture": source["ARCHITECTURE"],
            "nominalBitsFromExactTitle": bits,
            "title": source["TITLE"],
            "peakSndrDbFromAbstract": measured_peak_sndr_db,
            "surveyHighFrequencyInputHz": source["fin_hf [Hz]"],
            "surveyHighFrequencySndrDb": source["SNDR_hf [dB]"],
            "surveySampleRateHz": source["fs [Hz]"],
        },
        "idealQuantizerReference": {
            "formula": "6.02 * nominalBits + 1.76",
            "fullScaleSineSnrDb": ideal_full_scale_sine_snr_db,
        },
        "comparison": {
            "peakSndrShortfallDb": round(ideal_full_scale_sine_snr_db - measured_peak_sndr_db, 12),
            "enobFromPeakSndr": round(enob_from_peak_sndr, 12),
            "nominalMinusEnobBits": round(bits - enob_from_peak_sndr, 12),
        },
        "limits": [
            "This is a published specification versus an ideal quantizer reference, not a BitForge board measurement.",
            "The ideal reference is SNR; the published value is SNDR and therefore also includes distortion.",
            "The abstract does not state the input frequency for the 71.1 dB peak; do not assign the 22.5 MHz high-frequency field to that peak.",
            "The survey warns that author-reported metrics and included circuit power differ between publications.",
        ],
    }


def main() -> None:
    if len(sys.argv) == 1:
        workbook, license_text = fetch(WORKBOOK_URL), fetch(LICENSE_URL)
    elif len(sys.argv) == 3:
        workbook, license_text = Path(sys.argv[1]).read_bytes(), Path(sys.argv[2]).read_bytes()
    else:
        raise ValueError("Usage: python tools/adc-survey.py [WORKBOOK.xlsx LICENSE]")
    print(json.dumps(analyze(workbook, license_text), indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
