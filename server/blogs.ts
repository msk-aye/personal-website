
import { promises as fs } from "fs";
import path from "path";

export interface BlogPostFile {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  published: boolean;
  publishedAt: string;
  createdAt: string;
}

const BLOGS_DIR = () => process.env.BLOGS_DIR ?? path.join(process.cwd(), "blogs");

function parseFrontmatter(raw: string): { data: Record<string, string>; body: string } {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { data: {}, body: raw };
  const data: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    let value = line.slice(idx + 1).trim();
    if (!key || !value) continue;
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    data[key] = value;
  }
  return { data, body: raw.slice(m[0].length) };
}

function slugify(filename: string): string {
  return (
    filename
      .replace(/\.(md|markdown)$/i, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "post"
  );
}

// Stable numeric id derived from the slug — used by the comments table.
function hashId(slug: string): number {
  let h = 5381;
  for (let i = 0; i < slug.length; i++) h = ((h << 5) + h + slug.charCodeAt(i)) >>> 0;
  return (h % 2147483647) || 1;
}

function humanizeFilename(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function firstParagraph(body: string): string {
  const paragraphs = body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p && !p.startsWith("#") && !p.startsWith("```") && !p.startsWith("---"));
  const text = paragraphs[0] ?? "";
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~>#-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function excerptOf(body: string, maxLen = 220): string {
  const text = firstParagraph(body);
  if (text.length <= maxLen) return text;
  return text.slice(0, maxLen).trimEnd() + "…";
}

function titleFrom(body: string): string | null {
  const h1 = body.match(/^#\s+(.+)$/m);
  if (h1) return h1[1].trim();
  const anyH = body.match(/^#{2,6}\s+(.+)$/m);
  if (anyH) return anyH[1].trim();
  return null;
}

function parseDate(value: string | undefined, fallback: Date): string {
  if (value) {
    const d = new Date(value);
    if (!isNaN(d.getTime())) return d.toISOString();
  }
  return fallback.toISOString();
}

async function loadPost(filePath: string, slug: string): Promise<BlogPostFile> {
  const raw = await fs.readFile(filePath, "utf8");
  const stat = await fs.stat(filePath);
  const { data, body } = parseFrontmatter(raw);
  const publishedRaw = (data.published ?? "").toLowerCase();
  const published =
    publishedRaw === "" ? true : !["false", "0", "no", "draft"].includes(publishedRaw);
  const date = parseDate(data.date, stat.mtime);
  const title = data.title || titleFrom(body) || humanizeFilename(slug);
  return {
    id: hashId(slug),
    slug,
    title,
    excerpt: data.excerpt || excerptOf(body),
    content: body.trim(),
    published,
    publishedAt: date,
    createdAt: date,
  };
}

async function loadAll(ownerView: boolean): Promise<BlogPostFile[]> {
  const dir = BLOGS_DIR();
  let entries: string[];
  try {
    entries = await fs.readdir(dir);
  } catch {
    return [];
  }
  const posts: BlogPostFile[] = [];
  for (const name of entries) {
    if (name.startsWith("_")) continue; // _template and other non-post files
    if (!/\.(md|markdown)$/i.test(name)) continue;
    const slug = slugify(name);
    try {
      const post = await loadPost(path.join(dir, name), slug);
      if (ownerView || post.published) posts.push(post);
    } catch (err) {
      console.warn(`[Blogs] Failed to load ${name}:`, err);
    }
  }
  posts.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
  return posts;
}

export async function listPosts(ownerView: boolean): Promise<BlogPostFile[]> {
  return loadAll(ownerView);
}

export async function getPostBySlug(
  slug: string,
  ownerView: boolean
): Promise<BlogPostFile | undefined> {
  const posts = await loadAll(ownerView);
  return posts.find((p) => p.slug === slug);
}
