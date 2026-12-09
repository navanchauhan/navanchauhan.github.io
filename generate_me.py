import datetime
import hashlib
import json
import math
import os
import re
import shutil
import urllib.request
from html import unescape
from xml.sax.saxutils import escape as xml_escape

import rcssmin
from jinja2 import Environment, FileSystemLoader
from markdown2 import Markdown
from PIL import Image, ImageDraw, ImageFont

templates = Environment(loader=FileSystemLoader("templates"))
VERSIONED_ASSET_PATHS = [
    "Resources/assets/c-hyde.css",
    "Resources/assets/main.css",
    "Resources/assets/press.js",
    "Resources/assets/delight.css",
    "Resources/assets/delight.js",
    "Resources/assets/plates.js",
    "Resources/assets/tz-places.json",
    "Resources/manifest.json",
    "Resources/pwabuilder-sw-register.js",
    "Resources/pwabuilder-sw.js",
]
CSS_OUTPUT_PATHS = [
    "assets/c-hyde.css",
    "assets/main.css",
    "assets/delight.css",
]


def compute_asset_version():
    digest = hashlib.sha256()
    for path in VERSIONED_ASSET_PATHS:
        digest.update(path.encode("utf-8"))
        digest.update(b"\0")
        with open(path, "rb") as f:
            for chunk in iter(lambda: f.read(1024 * 1024), b""):
                digest.update(chunk)
        digest.update(b"\0")
    return digest.hexdigest()[:16]


BUILD_VERSION = compute_asset_version()
templates.globals["asset_version"] = BUILD_VERSION

READING_WORDS_PER_MINUTE = 220


def day_suffix(day):
    if 11 <= day <= 13:
        return "th"
    return {1: "st", 2: "nd", 3: "rd"}.get(day % 10, "th")


def format_date(date_str, html=False):
    dt = datetime.datetime.strptime(date_str[:10], "%Y-%m-%d")
    day = dt.day
    suffix = day_suffix(day)
    if html:
        suffix = f"<sup>{suffix}</sup>"
    return f"{day}{suffix} {dt.strftime('%B')}, {dt.year}"


templates.filters["pretty_date"] = lambda value: format_date(value, html=True)
templates.filters["pretty_date_inline"] = format_date
templates.filters["short_date"] = lambda value: (
    datetime.datetime.strptime(value[:10], "%Y-%m-%d").strftime("%-d %b")
)


def site_url(path="/"):
    """Return an absolute URL for a site-relative path."""
    if str(path).startswith(("http://", "https://")):
        return str(path)
    path = "/" + str(path).lstrip("/")
    return base_link.rstrip("/") + ("/" if path == "/" else path)


def source_relative_path(source_path):
    return os.path.relpath(source_path, src_folder).replace(os.sep, "/")


def source_html_path(source_path):
    relative_path = source_relative_path(source_path)
    if relative_path == "index.md":
        return "/"
    if relative_path.endswith("/index.md"):
        return "/" + relative_path[: -len("index.md")]
    return "/" + os.path.splitext(relative_path)[0] + ".html"


def output_html_path_for_source(source_path):
    html_path = source_html_path(source_path)
    if html_path == "/":
        html_path = "/index.html"
    elif html_path.endswith("/"):
        html_path += "index.html"
    return os.path.join(out_folder, html_path.lstrip("/"))


def iso_date(value):
    try:
        return (
            datetime.datetime.strptime(str(value), "%Y-%m-%d %H:%M").date().isoformat()
        )
    except (TypeError, ValueError):
        return None


templates.filters["iso_date"] = iso_date


def page_schema_type(source_path):
    relative_path = source_relative_path(source_path)
    return {"index.md": "WebSite", "about/index.md": "ProfilePage"}.get(
        relative_path, "CollectionPage"
    )


def build_json_ld(
    page_url, page_title, description, page_type="WebPage", metadata=None
):
    person_id = site_url("/about/") + "#person"
    website_id = site_url("/") + "#website"
    page_id = page_url + "#webpage"
    graph = [
        {
            "@type": "Person",
            "@id": person_id,
            "name": site_name,
            "url": author_url,
            "sameAs": author_same_as,
        },
        {
            "@type": "WebSite",
            "@id": website_id,
            "url": site_url("/"),
            "name": f_title,
            "description": f_description,
            "publisher": {"@id": person_id},
        },
    ]
    if metadata is not None:
        published_date = iso_date(metadata.get("date"))
        article = {
            "@type": "BlogPosting",
            "@id": page_id,
            "url": page_url,
            "headline": metadata.get("title", page_title),
            "description": metadata.get("description", description),
            "author": {"@id": person_id},
            "publisher": {"@id": person_id},
            "isPartOf": {"@id": website_id},
            "mainEntityOfPage": {"@id": page_id},
        }
        if published_date:
            article["datePublished"] = published_date
            article["dateModified"] = published_date
        if metadata.get("image_link"):
            article["image"] = metadata["image_link"]
        if metadata.get("tags"):
            article["keywords"] = metadata["tags"]
        graph.append(article)
    else:
        graph.append(
            {
                "@type": page_type,
                "@id": page_id,
                "url": page_url,
                "name": page_title,
                "description": description,
                "isPartOf": {"@id": website_id},
                "about": {"@id": person_id},
            }
        )
    return json.dumps(
        {"@context": "https://schema.org", "@graph": graph},
        ensure_ascii=False,
        indent=2,
    ).replace("</", "<\\/")


src_folder = "Content"
out_folder = "docs"
resources_folder = "Resources"
base_link = "https://web.navan.dev/"
f_title = "Navan's Archive"
f_description = "Rare Tips, Tricks and Posts"
site_name = "Navan Chauhan"
source_repository = "https://github.com/navanchauhan/navanchauhan.github.io"
author_url = base_link.rstrip("/") + "/about/"
author_same_as = [
    "https://github.com/navanchauhan",
    "https://x.com/navanchauhan",
    "https://matrix.to/#/@navan:navan.dev",
]
# Open Graph cards: a framed teal plate set in the site's own type. "Navan" in
# Abril Fatface (as in the sidebar), the title in EB Garamond Bold (as on the
# post page), an italic deck under a fleuron, and the date and tags in capitals.
ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
OG_FONT_DIR = os.path.join(ROOT_DIR, "Resources", "assets", "fonts")
OG_FONT_CACHE_DIR = os.path.join(ROOT_DIR, ".og-fonts")
OG_ABRIL_URL = "https://raw.githubusercontent.com/google/fonts/main/ofl/abrilfatface/AbrilFatface-Regular.ttf"
OG_W, OG_H = 1200, 630
OG_TEAL = (26, 91, 116)
OG_WHITE = (255, 255, 255)
OG_MIST = (214, 230, 236)
OG_LIGHT = (170, 205, 218)
OG_TITLE_W, OG_DECK_W, OG_FOOT_W = OG_W - 200, OG_W - 260, OG_W - 140
OG_TOP, OG_BOTTOM = 140, OG_H - 112  # room between the name and the footer


def _og_abril(size):
    path = os.path.join(OG_FONT_CACHE_DIR, "AbrilFatface-Regular.ttf")
    if not os.path.exists(path):
        os.makedirs(OG_FONT_CACHE_DIR, exist_ok=True)
        print("Downloading font: AbrilFatface-Regular.ttf")
        urllib.request.urlretrieve(OG_ABRIL_URL, path)
    return ImageFont.truetype(path, size)


def _og_garamond(style, size):
    return ImageFont.truetype(os.path.join(OG_FONT_DIR, f"EBGaramond-{style}.woff2"), size)


def _og_wrap_text(text, font, max_width):
    lines, current = [], []
    for word in text.split():
        trial = " ".join(current + [word])
        if font.getlength(trial) <= max_width or not current:
            current.append(word)
        else:
            lines.append(" ".join(current))
            current = [word]
    if current:
        lines.append(" ".join(current))
    return lines


def _og_caps_width(text, size):
    font = _og_garamond("Regular", size)
    text = text.upper()
    return sum(font.getlength(c) for c in text) + size * 0.18 * (len(text) - 1)


def _og_caps_centered(draw, y, text, size, fill):
    """Letter-spaced capitals; Pillow without libraqm can't turn on smcp."""
    font = _og_garamond("Regular", size)
    x = (OG_W - _og_caps_width(text, size)) / 2
    for char in text.upper():
        draw.text((x, y), char, font=font, fill=fill, anchor="ls")
        x += font.getlength(char) + size * 0.18


def _og_clip(lines, font, max_width, count):
    """Keep `count` lines, ending the last in an ellipsis if text was cut."""
    if len(lines) <= count:
        return lines
    kept = lines[:count]
    last = kept[-1] + "\u2026"
    while font.getlength(last) > max_width and " " in last:
        last = last.rsplit(" ", 1)[0] + "\u2026"
    return kept[:-1] + [last]


def _og_extent(font, lines, deck):
    """Cap height of the first title line down to the last baseline."""
    lead = font.size * 1.12
    height = font.size * 0.72 + lead * (len(lines) - 1)
    if deck:
        height += lead + 64 + 42 * (len(deck) - 1)
    return height


def _og_layout(title, description):
    """Largest title size that still leaves room for the whole deck."""
    deck_font = _og_garamond("Italic", 34)
    deck = _og_wrap_text(description, deck_font, OG_DECK_W) if description else []
    deck = _og_clip(deck, deck_font, OG_DECK_W, 2)
    room = OG_BOTTOM - OG_TOP
    for size in (81, 72, 63, 56, 50, 44):
        font = _og_garamond("Bold", size)
        lines = _og_wrap_text(title, font, OG_TITLE_W)
        if _og_extent(font, lines, deck) <= room:
            return font, lines, deck_font, deck
    while deck and _og_extent(font, lines, deck) > room:
        deck = _og_clip(deck, deck_font, OG_DECK_W, len(deck) - 1) if len(deck) > 1 else []
    return font, lines, deck_font, deck


def generate_og_image(title, description, tags, date, output_path):
    img = Image.new("RGB", (OG_W, OG_H), OG_TEAL)
    draw = ImageDraw.Draw(img)
    draw.rectangle([28, 28, OG_W - 29, OG_H - 29], outline=OG_LIGHT, width=3)
    draw.rectangle([38, 38, OG_W - 39, OG_H - 39], outline=OG_LIGHT, width=1)
    draw.text((OG_W / 2, 102), "Navan", font=_og_abril(32), fill=OG_MIST, anchor="ms")

    font, lines, deck_font, deck = _og_layout(title, description)
    lead = font.size * 1.12
    extent = _og_extent(font, lines, deck)
    y = OG_TOP + (OG_BOTTOM - OG_TOP - extent) / 2 + font.size * 0.72
    for i, line in enumerate(lines):
        draw.text((OG_W / 2, y), line, font=font, fill=OG_WHITE, anchor="ms")
        if i < len(lines) - 1:
            y += lead
    if deck:
        y += lead
        fleuron = _og_garamond("Regular", 34)
        draw.text((OG_W / 2, y + 4), "\u2767", font=fleuron, fill=OG_LIGHT, anchor="ms")
        y += 64
        for line in deck:
            draw.text((OG_W / 2, y), line, font=deck_font, fill=OG_MIST, anchor="ms")
            y += 42

    shown = list(tags)
    while True:
        footer = "  \u00b7  ".join(filter(None, [date, " \u00b7 ".join(shown)]))
        if not shown or _og_caps_width(footer, 16) <= OG_FOOT_W:
            break
        shown.pop()
    if footer:
        _og_caps_centered(draw, OG_H - 70, footer, 16, OG_LIGHT)

    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    img.save(output_path, optimize=True)
    return output_path


def og_date(value):
    if value == DEFAULT_POST_DATE:
        return ""
    day = datetime.datetime.strptime(value.strip()[:10], "%Y-%m-%d")
    return f"{day.day} {day:%B %Y}"


md = Markdown(
    extras=[
        "toc",
        "fenced-code-blocks",
        "metadata",
        "task_list",
        "tables",
        "target-blank-links",
        "header-ids",
        "latex",
        "mermaid",
        "footnotes",
    ]
)

h1_tag = re.compile(r"<h1[^>]*>(.*?)</h1>")
h1_block_tag = re.compile(r"<h1[^>]*>.*?</h1>", re.DOTALL)
pre_block_tag = re.compile(r"<pre[^>]*>.*?</pre>", re.DOTALL)
html_tag = re.compile(r"<[^>]+>")
word_tag = re.compile(r"\b[\w][\w'.:/+-]*\b")
paragraph_img_tag = re.compile(
    r'<p>\s*(<img\b[^>]*\balt="([^"]*)"[^>]*>)\s*</p>', re.DOTALL
)

RAW_TYPOGRAPHY_TAGS = frozenset(
    {"script", "style", "code", "pre", "math", "svg", "kbd", "samp", "var", "textarea", "option"}
)
HTML_TOKEN_RE = re.compile(r"(<!--.*?-->|<[^>]+>)", re.DOTALL)
TAG_NAME_RE = re.compile(r"^<\s*(/?)\s*([a-zA-Z0-9:_-]+)")


def _smartypants_text(text):
    """Apply bookish typographic punctuation to a plain text run."""
    if not text or not any(ch in text for ch in ('"', "'", "-", ".")):
        return text
    text = text.replace("...", "\u2026")
    text = re.sub(r"(?<!-)---(?!-)", "\u2014", text)
    text = re.sub(r"(?<!-)--(?!-)", "\u2013", text)
    # Straight double quotes: opening after start, whitespace, or opening punctuation.
    text = re.sub('(^|[\\s(\\[{\u2014\u2013])"', "\\1\u201c", text)
    text = text.replace('"', "\u201d")
    # Apostrophes before decades or contractions like '20s, 'tis, 'em.
    text = re.sub("(^|[\\s(\\[{\u2014\u2013\u201c])'(\\d{2}s?\\b)", "\\1\u2019\\2", text)
    # Opening single quotes.
    text = re.sub("(^|[\\s(\\[{\u2014\u2013\u201c])'", "\\1\u2018", text)
    # Remaining single quotes / apostrophes become right single quotation mark.
    text = text.replace("'", "\u2019")
    return text


def smartypants_html(html):
    """Transform straight quotes, dashes, and ellipses in prose text nodes only."""
    if not html:
        return html
    out = []
    skip_depth = 0
    for token in HTML_TOKEN_RE.split(html):
        if not token:
            continue
        if token.startswith("<"):
            out.append(token)
            if token.startswith("<!--") or token.startswith("<!"):
                continue
            match = TAG_NAME_RE.match(token)
            if match:
                closing, name = match.group(1), match.group(2).lower()
                self_closing = token.rstrip().endswith("/>")
                if name in RAW_TYPOGRAPHY_TAGS and not self_closing:
                    if closing:
                        skip_depth = max(0, skip_depth - 1)
                    else:
                        skip_depth += 1
        elif skip_depth == 0:
            out.append(_smartypants_text(token))
        else:
            out.append(token)
    return "".join(out)


def estimate_reading_time_minutes(html):
    readable_html = re.sub(pre_block_tag, " ", html)
    plain_text = re.sub(html_tag, " ", readable_html)
    word_count = len(re.findall(word_tag, unescape(plain_text)))
    return max(1, math.ceil(word_count / READING_WORDS_PER_MINUTE))


def add_image_captions(html):
    def replace_image(match):
        image_html = match.group(1)
        alt_text = unescape(match.group(2)).strip()
        if not alt_text:
            return match.group(0)
        return (
            '<figure class="post-figure">'
            f"{image_html}"
            f'<figcaption class="post-caption">{alt_text}</figcaption>'
            "</figure>"
        )

    return re.sub(paragraph_img_tag, replace_image, html)


DEFAULT_POST_DATE = "2003-12-21 00:00"
DROPCAP_MIN_CHARS = 180
first_paragraph_tag = re.compile(r"\A<p>(.*?)</p>", re.DOTALL)


def plain_text(html):
    return re.sub(r"\s+", " ", unescape(re.sub(html_tag, "", html))).strip()


def add_drop_cap(body):
    """Mark a long, letter-led opening paragraph so CSS can set a drop cap."""
    match = re.match(first_paragraph_tag, body)
    if not match:
        return body
    inner = match.group(1)
    if not re.match(r"[A-Za-z]", inner):
        return body
    if len(plain_text(inner)) < DROPCAP_MIN_CHARS:
        return body
    return '<p class="has-dropcap">' + body[len("<p>") :]


def build_post_content(html, metadata, toc_html):
    title_match = re.search(h1_tag, html)
    title = title_match.group(1) if title_match else metadata.get("title", "")
    title = smartypants_html(title)

    body = re.sub(h1_block_tag, "", html, count=1).lstrip()
    body = add_image_captions(body)
    body = smartypants_html(body)
    body = add_drop_cap(body)
    toc = smartypants_html(toc_html) if len(re.findall(r"<li>", toc_html)) > 1 else ""
    content_metadata = dict(metadata)
    content_metadata["reading_time"] = estimate_reading_time_minutes(body)

    return {
        "metadata": content_metadata,
        "title": title,
        "toc": toc,
        "body": body,
    }


def render_markdown_post(
    html,
    template="post.html",
    posts=None,
    title=None,
    page_url=None,
    markdown_link=None,
    page_type="WebPage",
):
    if posts is None:
        posts = []
    if len(posts) != 0:
        posts = sorted(posts, key=lambda i: i["date"], reverse=True)

    content_metadata = html.get("metadata", {}) if isinstance(html, dict) else {}
    page_url = page_url or content_metadata.get("absolute_link") or site_url("/")
    markdown_link = markdown_link or content_metadata.get("markdown_link")
    page_title = content_metadata.get("title") or title or site_name
    page_description = content_metadata.get("description") or f_description
    json_ld = build_json_ld(
        page_url,
        page_title,
        page_description,
        page_type="BlogPosting" if content_metadata else page_type,
        metadata=content_metadata or None,
    )

    context = {
        "content": html,
        "posts": posts,
        "title": title,
        "page_url": page_url,
        "markdown_link": markdown_link,
        "json_ld": json_ld,
    }
    return templates.get_template(template).render(**context)


def minify_css_outputs():
    for relative_path in CSS_OUTPUT_PATHS:
        path = os.path.join(out_folder, relative_path)
        with open(path, "r", encoding="utf-8") as f:
            css = f.read()
        minified = rcssmin.cssmin(css, keep_bang_comments=True)
        with open(path, "w", encoding="utf-8") as f:
            f.write(minified)
            f.write("\n")


def prepare_output_folder():
    if os.path.isdir(out_folder):
        shutil.rmtree(out_folder)
    os.makedirs(out_folder, exist_ok=True)
    open(os.path.join(out_folder, ".gitkeep"), "a", encoding="utf-8").close()


def write_text(path, text):
    with open(path, "w", encoding="utf-8") as output:
        output.write(text)


def latest_post_date(posts):
    return max(
        filter(None, (iso_date(post.get("date")) for post in posts)), default=None
    )


def write_sitemap(index_pages, posts, sections, tags):
    entries = {site_url("/"): None}

    for fpath in index_pages:
        relative_path = source_relative_path(fpath)
        page_posts = (
            posts
            if relative_path == "index.md"
            else sections.get(os.path.dirname(relative_path), [])
        )
        entries[site_url(source_html_path(fpath))] = latest_post_date(page_posts)

    for post in posts:
        entries[site_url(post["link"])] = iso_date(post.get("date"))

    entries[site_url("/tags/")] = latest_post_date(posts)
    for tag, tag_posts in tags.items():
        entries[site_url(f"/tags/{tag}.html")] = latest_post_date(tag_posts)

    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ]
    for url in sorted(entries):
        lines.append("  <url>")
        lines.append(f"    <loc>{xml_escape(url)}</loc>")
        if entries[url]:
            lines.append(f"    <lastmod>{entries[url]}</lastmod>")
        lines.append("  </url>")
    lines.append("</urlset>")

    write_text(os.path.join(out_folder, "sitemap.xml"), "\n".join(lines) + "\n")


MARGIN_QUOTE_LIMIT = 120
MARGIN_PUNCTUATION = str.maketrans(
    {"‘": "'", "’": "'", "“": '"', "”": '"', "—": "-", "–": "-", "…": "..."}
)


def margin_text(markup):
    """Plain ASCII text from a line of quote markup, or None if the quill's
    script can't write it."""
    text = re.sub(r"<[^>]+>", " ", markup)
    text = unescape(text).replace("*", "").translate(MARGIN_PUNCTUATION)
    text = re.sub(r"\s+", " ", text).strip()
    if not text or any(not (32 <= ord(ch) < 127) for ch in text):
        return None
    return text


def write_margin_quotes():
    """Collect the short quotes and sidebar mottos the quill writes in the
    margin of every page."""
    quotes = []
    with open(os.path.join(src_folder, "misc", "quotes.md"), encoding="utf-8") as f:
        for line in f:
            if not line.startswith("> "):
                continue
            body, _, cite = line[2:].partition("<cite>")
            text = margin_text(body)
            if not text:
                continue
            # Drop wrapping quote marks, but not ones that open a dialogue.
            if text.startswith('"') and text.endswith('"') and text.count('"') == 2:
                text = text[1:-1].strip()
            # The author is the first emphasised name in the citation, or
            # everything up to the first comma.
            named = re.search(r"\*([^*]+)\*", cite)
            by = margin_text(named.group(1) if named else cite) or ""
            by = re.sub(r"\s*\([^)]*\)", "", by.lstrip("- "))
            if not named:
                by = by.split(",")[0]
            by = by.strip()
            if len(text) + len(by) <= MARGIN_QUOTE_LIMIT:
                quotes.append({"text": text, "by": by})

    with open(os.path.join("templates", "sidebar.html"), encoding="utf-8") as f:
        phrases = re.search(r"let phrases = \[(.*?)\];", f.read(), re.S)
    for phrase in re.findall(r'"([^"]+)"', phrases.group(1) if phrases else ""):
        text = margin_text(phrase)
        if text and text != "Something Funny":
            quotes.append({"text": text, "by": ""})

    write_text(
        os.path.join(out_folder, "assets", "margin-quotes.json"),
        json.dumps(quotes, ensure_ascii=True),
    )


def write_llms_txt(posts):
    def link(label, url):
        safe_label = str(label).replace("\\", "\\\\").replace("]", "\\]")
        return f"[{safe_label}]({url})"

    core_links = (
        ("Homepage", "/"),
        ("About and links", "/about/"),
        ("All posts", "/posts/"),
        ("RSS / Atom feed", "/feed.rss"),
        ("Sitemap", "/sitemap.xml"),
        ("Privacy policy", "/misc/generic-privacy-policy.html"),
        ("Colophon", "/colophon/"),
        ("Source repository", source_repository),
    )
    lines = [
        "# Navan Chauhan",
        "",
        "> Personal website and archive for Navan Chauhan.",
        (
            "> The site contains software projects, technical writing, tutorials, "
            "and personal notes."
        ),
        "",
        "## Core resources",
        *(f"- {link(label, site_url(path))}" for label, path in core_links),
        "",
        "## Published pages",
    ]

    for post in sorted(posts, key=lambda item: item["date"], reverse=True):
        description = re.sub(r"\s+", " ", str(post.get("description") or "")).strip()
        suffix = f": {description}" if description else ""
        lines.append(
            f"- {link(post['title'], site_url(post['link']))}"
            f"{suffix} ({link('Markdown', post['markdown_link'])})"
        )

    write_text(os.path.join(out_folder, "llms.txt"), "\n".join(lines) + "\n")


def build_search_index(posts):
    """Entries for the search palette and the 404 page's suggestions."""
    return [
        {
            "t": post["plain_title"],
            "u": post["link"],
            "d": post["date"][:10] if post["year"] else "",
            "s": post.get("description", "") or "",
            "g": post["tags"],
            "m": post.get("reading_time", 0),
            "k": post["link"].strip("/").split("/")[0],
        }
        for post in sorted(posts, key=lambda item: item["date"], reverse=True)
    ]


def write_post_pages(pages):
    """Write a section's posts, each linked to its dated neighbours."""
    dated = sorted(
        (page for page in pages if page["post"]["year"]),
        key=lambda page: page["post"]["date"],
    )
    for i, page in enumerate(dated):
        page["content"]["older"] = dated[i - 1]["post"] if i > 0 else None
        page["content"]["newer"] = dated[i + 1]["post"] if i + 1 < len(dated) else None
    for page in pages:
        write_text(page["path"], render_markdown_post(page["content"]))


TEX_LOGOS = {
    r"$\LaTeX$": '<span class="latex">L<sup>a</sup>T<sub>e</sub>X</span>',
    r"$\TeX$": '<span class="tex">T<sub>e</sub>X</span>',
}


def tex_logos(source):
    """Set the TeX logos in HTML; Safari drops MathML's mpadded voffset."""
    for math, logo in TEX_LOGOS.items():
        source = source.replace(math, logo)
    return source


def load_post(source_path):
    with open(source_path, encoding="utf-8") as source:
        html = md.convert(tex_logos(source.read()))

    toc_html = md._toc_html
    title = re.search(h1_tag, html).group(1)
    post = html.metadata
    post.update(
        title=title,
        link=source_html_path(source_path),
        markdown_link=site_url("/" + source_relative_path(source_path)),
    )
    post["absolute_link"] = site_url(post["link"])
    post["tags"] = (
        sorted(tag.strip().replace(" ", "-") for tag in post["tags"].split(","))
        if "tags" in post
        else []
    )
    post.setdefault("date", DEFAULT_POST_DATE)
    post["year"] = post["date"][:4] if post["date"] != DEFAULT_POST_DATE else ""
    post["plain_title"] = plain_text(title)
    post["image_link"] = "/images/opengraph" + source_path.replace(
        src_folder, ""
    ).replace("md", "png")

    image_path = "./Resources" + post["image_link"]
    if not os.path.exists(image_path):
        print(f"Generating OG image for {source_path}")
        generate_og_image(
            post["plain_title"],
            plain_text(post.get("description", "")),
            post["tags"],
            og_date(post["date"]),
            image_path,
        )
    post["image_link"] = base_link[:-1] + post["image_link"]
    return html, toc_html, post


def main():
    prepare_output_folder()

    posts, post_html, sections, tags, index_pages = [], [], {}, {}, []
    for walk_path, subdirectories, filenames in os.walk(src_folder):
        if walk_path == src_folder:
            index_pages.extend(
                os.path.join(walk_path, name)
                for name in filenames
                if name != ".DS_Store"
            )
            continue
        if subdirectories:
            print("Multiple Sub-Folders not Supported")
            continue

        section_posts = []
        section_pages = []
        os.makedirs(walk_path.replace(src_folder, out_folder), exist_ok=True)
        print("No sub folder")
        print(f"Posts in {walk_path}")
        for filename in filenames:
            source_path = os.path.join(walk_path, filename)
            if filename == "index.md":
                index_pages.append(source_path)
                continue
            if filename == ".DS_Store":
                continue

            html, toc_html, post = load_post(source_path)
            draft = post.get("draft")
            if draft is True or str(draft).strip().lower() in {"true", "yes", "1"}:
                continue

            shutil.copyfile(
                source_path, os.path.join(out_folder, source_relative_path(source_path))
            )
            section_posts.append(post)
            posts.append(post)
            html.metadata = post
            post_html.append(html)
            for tag in post["tags"]:
                tags.setdefault(tag, []).append(post)
            page_content = build_post_content(html, post, toc_html)
            post["reading_time"] = page_content["metadata"]["reading_time"]
            section_pages.append(
                {
                    "post": post,
                    "content": page_content,
                    "path": output_html_path_for_source(source_path),
                }
            )
        write_post_pages(section_pages)
        sections[walk_path.replace(f"{src_folder}/", "")] = section_posts

    print(tags.keys())
    tag_folder = os.path.join(out_folder, "tags")
    os.makedirs(tag_folder, exist_ok=True)
    for tag, tag_posts in tags.items():
        write_text(
            os.path.join(tag_folder, tag + ".html"),
            render_markdown_post(
                f"<h1>{tag}</h1><p>Posts tagged '{tag}'</p>",
                template="section.html",
                posts=tag_posts,
                title=f'"{tag}"',
                page_url=site_url(f"/tags/{tag}.html"),
            ),
        )
    write_text(
        os.path.join(tag_folder, "index.html"),
        templates.get_template("tags.html").render(
            tags=tags.items(),
            page_url=site_url("/tags/"),
            json_ld=build_json_ld(
                site_url("/tags/"),
                "Tags",
                "Browse posts by tag.",
                page_type="CollectionPage",
            ),
        ),
    )

    for source_path in index_pages:
        shutil.copyfile(
            source_path, os.path.join(out_folder, source_relative_path(source_path))
        )
        with open(source_path, encoding="utf-8") as source:
            html = smartypants_html(md.convert(tex_logos(source.read())))
        page_url = site_url(source_html_path(source_path))
        markdown_link = site_url("/" + source_relative_path(source_path))
        section = source_path.replace(f"{src_folder}/", "").replace("/index.md", "")
        is_section = section in sections
        page = render_markdown_post(
            html,
            template="section.html" if is_section else "index.html",
            posts=(
                sections[section]
                if is_section
                else [p for p in posts if p.get("visible_on_main", "true") != "false"]
            ),
            title=source_path.split("/")[-2].title() if is_section else None,
            page_url=page_url,
            markdown_link=markdown_link,
            page_type=page_schema_type(source_path),
        )
        write_text(output_html_path_for_source(source_path), page)

    search_index = build_search_index(posts)

    for post in post_html:
        post.metadata["link"] = "https://web.navan.dev" + post.metadata["link"]
        post.metadata["date"] = datetime.datetime.strptime(
            post.metadata["date"], "%Y-%m-%d %H:%M"
        ).isoformat()
    write_text(
        os.path.join(out_folder, "feed.rss"),
        templates.get_template("feed.rss").render(
            feed={
                "title": f_title,
                "date": datetime.datetime.now().isoformat(),
                "description": f_description,
                "link": base_link,
            },
            posts=post_html,
        ),
    )
    write_text(
        os.path.join(out_folder, "404.html"),
        templates.get_template("404.html").render(),
    )

    shutil.copytree(resources_folder, out_folder, dirs_exist_ok=True)
    write_sitemap(index_pages, posts, sections, tags)
    write_llms_txt(posts)
    write_margin_quotes()
    write_text(
        os.path.join(out_folder, "assets", "search.json"),
        json.dumps(search_index, ensure_ascii=False, separators=(",", ":")),
    )
    minify_css_outputs()


if __name__ == "__main__":
    main()
