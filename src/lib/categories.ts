/**
 * Categorias do catálogo, com hierarquia (pai › filho).
 *
 * A tabela `categories` guarda a árvore: `parent_id` nulo é categoria raiz.
 * O produto aponta para ela por `category_id`. A coluna `products.category`
 * (texto) fica como legado para não quebrar builds antigos.
 */
import { supabase, getSupabaseClient } from "./supabase";

export interface CategoryRow {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
  sort_order: number;
}

export interface Category extends CategoryRow {
  children: Category[];
}

/** Carrega a árvore montada. Sem Supabase, devolve lista vazia. */
export async function getCategoryTree(): Promise<Category[]> {
  const client = supabase;
  if (!client) return [];

  const { data, error } = await client
    .from("categories")
    .select("id,name,slug,parent_id,sort_order")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  if (error) {
    console.warn("[categories] Falha ao carregar categorias:", error);
    return [];
  }

  return buildTree((data ?? []) as CategoryRow[]);
}

/** Monta a árvore a partir da lista plana. */
export function buildTree(rows: CategoryRow[]): Category[] {
  const byId = new Map<string, Category>();
  rows.forEach((r) => byId.set(r.id, { ...r, children: [] }));

  const roots: Category[] = [];
  byId.forEach((cat) => {
    const pai = cat.parent_id ? byId.get(cat.parent_id) : undefined;
    if (pai) pai.children.push(cat);
    else roots.push(cat);
  });

  const ordenar = (lista: Category[]) => {
    lista.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, "pt-BR"));
    lista.forEach((c) => ordenar(c.children));
  };
  ordenar(roots);
  return roots;
}

/** Achata a árvore em pares (categoria, nível) para montar selects. */
export function flattenTree(tree: Category[], nivel = 0): Array<{ cat: Category; nivel: number }> {
  const out: Array<{ cat: Category; nivel: number }> = [];
  tree.forEach((c) => {
    out.push({ cat: c, nivel });
    out.push(...flattenTree(c.children, nivel + 1));
  });
  return out;
}

export function slugify(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export interface CategoryInput {
  name: string;
  parent_id: string | null;
  sort_order?: number;
}

async function exigirAdmin() {
  const client = getSupabaseClient();
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  if (!data.session) {
    throw new Error("É necessário estar autenticado como administrador para alterar categorias.");
  }
  return client;
}

export async function createCategory(input: CategoryInput): Promise<CategoryRow> {
  const client = await exigirAdmin();
  const name = input.name?.trim();
  if (!name) throw new Error("O nome da categoria é obrigatório.");

  const { data, error } = await client
    .from("categories")
    .insert({ name, slug: slugify(name), parent_id: input.parent_id, sort_order: input.sort_order ?? 100 })
    .select("id,name,slug,parent_id,sort_order")
    .single();

  if (error) throw new Error(`Falha ao criar categoria: ${error.message}`);
  return data as CategoryRow;
}

export async function updateCategory(id: string, input: Partial<CategoryInput>): Promise<CategoryRow> {
  const client = await exigirAdmin();
  const patch: Record<string, unknown> = {};
  if (input.name !== undefined) {
    patch.name = input.name.trim();
    patch.slug = slugify(input.name);
  }
  if (input.parent_id !== undefined) patch.parent_id = input.parent_id;
  if (input.sort_order !== undefined) patch.sort_order = input.sort_order;
  patch.updated_at = new Date().toISOString();

  const { data, error } = await client
    .from("categories")
    .update(patch)
    .eq("id", id)
    .select("id,name,slug,parent_id,sort_order")
    .single();

  if (error) throw new Error(`Falha ao atualizar categoria: ${error.message}`);
  return data as CategoryRow;
}

export async function deleteCategory(id: string): Promise<void> {
  const client = await exigirAdmin();
  const { error } = await client.from("categories").delete().eq("id", id);
  if (error) throw new Error(`Falha ao remover categoria: ${error.message}`);
}

/** Quantos produtos em cada categoria (direto, sem somar filhos). */
export async function contarProdutosPorCategoria(): Promise<Record<string, number>> {
  const client = supabase;
  if (!client) return {};

  const { data, error } = await client.from("products").select("category_id");
  if (error || !data) return {};

  const contagem: Record<string, number> = {};
  (data as Array<{ category_id: string | null }>).forEach((p) => {
    if (p.category_id) contagem[p.category_id] = (contagem[p.category_id] ?? 0) + 1;
  });
  return contagem;
}
