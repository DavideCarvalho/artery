#!/usr/bin/env python3
"""Write packages/artery-i18n/data.blood and cldr_tests.blood from CLDR.

    python3 tools/i18n-data.py <folder of cldr-common-49.zip, unpacked>

The archive is https://unicode.org/Public/cldr/49/cldr-common-49.zip; its SHA-512 is in
hashes/SHASUM512.txt beside it. Only `common/main` and `common/supplemental/plurals.xml`
are read. The plural RULES are written by hand in plural.blood; their samples come from here.
"""

import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

PACKAGE = Path(__file__).resolve().parent.parent / "packages" / "artery-i18n"

# The locale as Blood names it, the CLDR files it inherits from (nearest first), its own name.
LOCALES = [
    ("en", ["en"], "English"),
    ("pt", ["pt"], "Português"),
    ("pt-PT", ["pt_PT", "pt"], "Português (Portugal)"),
    ("es", ["es"], "Español"),
    ("fr", ["fr"], "Français"),
    ("de", ["de"], "Deutsch"),
    ("it", ["it"], "Italiano"),
    ("nl", ["nl"], "Nederlands"),
    ("pl", ["pl"], "Polski"),
    ("ru", ["ru"], "Русский"),
    ("uk", ["uk"], "Українська"),
    ("ja", ["ja"], "日本語"),
    ("zh", ["zh"], "中文"),
    ("ko", ["ko"], "한국어"),
    ("tr", ["tr"], "Türkçe"),
    ("ar", ["ar"], "العربية"),
]
# Every other currency is written with its code.
CURRENCIES = ["ARS", "AUD", "BRL", "CAD", "CHF", "CLP", "CNY", "COP", "DKK", "EUR", "GBP", "INR",
              "JPY", "KRW", "MXN", "NOK", "PEN", "PLN", "RUB", "SEK", "TRY", "UAH", "USD"]


def main(cldr):
    cache = {}

    def tree(name):
        if name not in cache:
            cache[name] = ET.parse(Path(cldr) / "common" / "main" / f"{name}.xml").getroot()
        return cache[name]

    def first(chain, find):
        for name in chain + ["root"]:
            found = find(tree(name))
            if found is not None:
                return found
        return None

    def text(path):
        def find(t):
            e = t.find(path)
            return None if e is None else e.text
        return find

    def months(width):
        path = (".//calendar[@type='gregorian']/months/monthContext[@type='format']"
                f"/monthWidth[@type='{width}']")

        def find(t):
            w = t.find(path)
            if w is None or w.find("alias") is not None:
                return None
            names = [m.text for m in w.findall("month") if not m.get("alt")]
            return names if len(names) == 12 else None
        return find

    def date(kind, group, length):
        return text(f".//calendar[@type='gregorian']/{group}/{kind}Length[@type='{length}']"
                    f"/{kind}/pattern")

    def period(which):
        return text(".//calendar[@type='gregorian']/dayPeriods/dayPeriodContext[@type='format']"
                    f"/dayPeriodWidth[@type='abbreviated']/dayPeriod[@type='{which}']")

    out = ["namespace artery.i18n", "",
           "// Written by tools/i18n-data.py from CLDR 49 (common/main). Do not edit.", ""]
    out.append("priv fn format_of(locale: str) -> Format {")
    out.append("    match locale {")
    for locale, chain, _ in LOCALES:
        symbols = "numbers/symbols[@numberSystem='latn']/"
        system = first(chain, text("numbers/defaultNumberingSystem"))
        assert system == "latn", f"{locale} writes {system} digits: only latn is written here"
        standard = ("numbers/currencyFormats[@numberSystem='latn']/currencyFormatLength/"
                    "currencyFormat[@type='standard']/pattern")

        def money(t, path=standard):
            for length in t.findall("numbers/currencyFormats[@numberSystem='latn']/currencyFormatLength"):
                if length.get("type") is None:
                    for f in length.findall("currencyFormat[@type='standard']"):
                        for p in f.findall("pattern"):
                            if not p.get("alt"):
                                return p.text
            return None

        pattern = first(chain, money)
        positive, _, negative = pattern.partition(";")

        def side(p):
            return p.replace("#,##0.00", "{n}")

        fields = {
            "decimal": first(chain, text(symbols + "decimal")),
            "group": first(chain, text(symbols + "group")),
            "minus": first(chain, text(symbols + "minusSign")),
        }
        at_least = first(chain, text("numbers/minimumGroupingDigits")) or "1"
        wide = first(chain, months("wide"))
        short = first(chain, months("abbreviated")) or wide
        record = [f'{k}: {lit(v)}' for k, v in fields.items()]
        record.append(f"at_least: {at_least}")
        record.append("months: " + lits(wide))
        record.append("short_months: " + lits(short))
        record.append("date: " + lit(first(chain, date("dateFormat", "dateFormats", "medium"))))
        record.append("long_date: " + lit(first(chain, date("dateFormat", "dateFormats", "long"))))
        record.append("time: " + lit(first(chain, date("timeFormat", "timeFormats", "short"))))
        record.append("date_time: " + lit(first(chain, date("dateTimeFormat", "dateTimeFormats", "medium"))))
        record.append("am: " + lit(first(chain, period("am")) or "AM"))
        record.append("pm: " + lit(first(chain, period("pm")) or "PM"))
        record.append("money: " + lit(side(positive)))
        record.append("money_below_zero: " + lit(side(negative)))
        held = []
        for code in CURRENCIES:
            def symbol(t, code=code):
                for c in t.findall(f"numbers/currencies/currency[@type='{code}']/symbol"):
                    if not c.get("alt") and c.text != "↑↑↑":
                        return c.text
                return None
            sign = first(chain, symbol)
            if sign and sign != code:
                held.append(f"({lit(code)}, {lit(sign)})")
        record.append("signs: [" + ", ".join(held) + "]")
        arm = "_" if locale == "en" else None
        if arm is None:
            out.append(f"        {lit(locale)} => Format {{ {', '.join(record)} }}")
        else:
            english = f"        _ => Format {{ {', '.join(record)} }}"
    out.append(english)
    out += ["    }", "}", ""]
    out.append("/// A language's name in itself, for a menu: `Español`. `None` for one with no rules here.")
    out.append("pub fn own_name(locale: str) -> Option<str> {")
    out.append('    if locale.eq_ignore_ascii_case("pt-PT") { return .Some("Português (Portugal)") }')
    out.append("    match language_of(locale) {")
    for locale, _, name in LOCALES:
        if locale != "pt-PT":
            out.append(f"        {lit(locale)} => .Some({lit(name)})")
    out += ["        _ => .None", "    }", "}", ""]
    (PACKAGE / "data.blood").write_text("\n".join(out))
    samples(Path(cldr))


def samples(cldr):
    rules = ET.parse(cldr / "common" / "supplemental" / "plurals.xml").getroot()
    out = ["namespace artery.i18n", "",
           "// The samples of CLDR 49, common/supplemental/plurals.xml, written by tools/i18n-data.py:",
           "// locale, category, its @integer and @decimal lists.",
           "priv fn cldr_samples() -> Vec<(str, str, str)> {", "    ["]
    for locale, chain, _ in LOCALES:
        wanted = "pt_PT" if locale == "pt-PT" else chain[0]
        named = "pt-BR" if locale == "pt" else locale
        for group in rules.iter("pluralRules"):
            if wanted in group.get("locales").split():
                for rule in group.findall("pluralRule"):
                    found = rule.text[rule.text.index("@"):].strip()
                    out.append(f"        ({lit(named)}, {lit(rule.get('count'))}, {lit(found)}),")
    out += ["    ]", "}", ""]
    (PACKAGE / "cldr_tests.blood").write_text("\n".join(out))


def lit(value):
    """A Blood text. What cannot be seen is written as its number."""
    out = ""
    for c in value:
        if c in '"\\':
            out += "\\" + c
        elif c != " " and (c.isspace() or ord(c) in (0x061C, 0x200E, 0x200F)):
            out += f"\\u{{{ord(c):x}}}"
        else:
            out += c
    # `$$` is a `$` that names nothing.
    out = re.sub(r"\$(?=[A-Za-z_{$])", "$$", out)
    return f'"{out}"'


def lits(values):
    return "[" + ", ".join(lit(v) for v in values) + "]"


if __name__ == "__main__":
    main(sys.argv[1])
