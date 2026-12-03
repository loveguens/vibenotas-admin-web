import "./OfficialContentPage.css";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Archive,
  Pencil,
  Plus,
  BookOpen,
  FileText,
  RefreshCw,
  Search,
  Tag,
  X,
} from "lucide-react";

import {
  getOfficialPublication,
  publishOfficialPublication,
  archiveOfficialPublication,
  getOfficialPublicationWithTags,
  listOfficialGlobalTags,
  assignOfficialPublicationTags,
  createOfficialPublication,
  updateOfficialPublication,
  listOfficialPublications,
  type OfficialContentStatus,
  type OfficialGlobalTag,
  type OfficialPublicationDetail,
  type OfficialPublicationSummary,
} from "../services/officialContentApi";

type StatusFilter = "ALL" | OfficialContentStatus;
const OFFICIAL_PAGE_LIMIT = 20;

const statusLabels: Record<OfficialContentStatus, string> = {
  DRAFT: "Borrador",
  PUBLISHED: "Publicada",
  ARCHIVED: "Archivada",
};

const statusClasses: Record<OfficialContentStatus, string> = {
  DRAFT:
    "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/20",
  PUBLISHED:
    "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/20",
  ARCHIVED:
    "bg-slate-100 text-slate-700 border-slate-200 dark:bg-white/5 dark:text-slate-300 dark:border-white/10",
};

function formatDate(value: string | null | undefined): string {
  if (!value) return "Sin fecha";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Sin fecha";

  return date.toLocaleDateString("es-CL", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function errorMessage(error: unknown): string {
  if (typeof error === "object" && error !== null) {
    const candidate = error as {
      message?: unknown;
      response?: {
        status?: number;
        data?: { message?: unknown };
      };
    };

    if (candidate.response?.status === 403) {
      return "No tienes permisos para consultar publicaciones oficiales.";
    }

    if (candidate.response?.status === 404) {
      return "El backend editorial aun no esta disponible en este entorno.";
    }

    const backendMessage = candidate.response?.data?.message;

    if (typeof backendMessage === "string" && backendMessage.trim()) {
      return backendMessage;
    }

    if (typeof candidate.message === "string") {
      return candidate.message;
    }
  }

  return "No se pudieron cargar las publicaciones oficiales.";
}

type EditorMode = "create" | "edit";

type EditorForm = {
  id: string | null;
  slug: string;
  title: string;
  summary: string;
  body: string;
};

const emptyEditorForm: EditorForm = {
  id: null,
  slug: "",
  title: "",
  summary: "",
  body: "",
};
export default function OfficialContentPage() {
  const [lifecycleAction, setLifecycleAction] = useState<{
    id: string;
    title: string;
    action: "publish" | "archive";
  } | null>(null);
  const [lifecycleConfirmation, setLifecycleConfirmation] = useState("");
  const [lifecycleSaving, setLifecycleSaving] = useState(false);
  const [lifecycleError, setLifecycleError] = useState("");
  const lifecycleLockRef = useRef(false);
  const [tagOpen, setTagOpen] = useState(false);
  const [tagLoading, setTagLoading] = useState(false);
  const [tagSaving, setTagSaving] = useState(false);
  const [tagError, setTagError] = useState("");
  const [tagCatalog, setTagCatalog] = useState<OfficialGlobalTag[]>([]);
  const [tagSelected, setTagSelected] = useState<string[]>([]);
  const [tagOriginal, setTagOriginal] = useState<string[]>([]);
  const [tagContentId, setTagContentId] = useState<string | null>(null);
  const [tagSearch, setTagSearch] = useState("");
  const tagRequestRef = useRef(0);
  const tagSaveLockRef = useRef(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorMode, setEditorMode] = useState<EditorMode>("create");
  const [editorForm, setEditorForm] =
    useState<EditorForm>(emptyEditorForm);
  const [editorSaving, setEditorSaving] = useState(false);
  const editorSaveLockRef = useRef(false);
  const [editorError, setEditorError] = useState("");
  const [publications, setPublications] = useState<
    OfficialPublicationSummary[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("ALL");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<
    OfficialPublicationDetail | null
  >(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 350);

    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;

    async function load(): Promise<void> {
      setLoading(true);
      setError("");

      try {
        const result = await listOfficialPublications(
          page,
          OFFICIAL_PAGE_LIMIT,
          filter,
          debouncedSearch,
        );

        if (active) {
          if (
            result.total > 0 &&
            result.publications.length === 0 &&
            page > 1
          ) {
            setPage(Math.min(
              page - 1,
              Math.ceil(result.total / OFFICIAL_PAGE_LIMIT),
            ));
            return;
          }

          setPublications(result.publications);
          setTotal(result.total);
        }
      } catch (caught: unknown) {
        if (active) {
          setPublications([]);
          setTotal(0);
          setError(errorMessage(caught));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [reloadKey, page, filter, debouncedSearch]);

  useEffect(() => {
    let active = true;

    if (!selectedId) {
      return () => {
        active = false;
      };
    }

    const id = selectedId;

    async function loadDetail(): Promise<void> {
      setDetail(null);
      setDetailError("");
      setDetailLoading(true);

      try {
        const item = await getOfficialPublication(id);

        if (active) {
          setDetail(item);
        }
      } catch (caught: unknown) {
        if (active) {
          setDetailError(errorMessage(caught));
        }
      } finally {
        if (active) {
          setDetailLoading(false);
        }
      }
    }

    void loadDetail();

    return () => {
      active = false;
    };
  }, [selectedId]);

  function openCreateEditor(): void {
    if (editorSaveLockRef.current || editorSaving) return;

    setEditorMode("create");
    setEditorForm({ ...emptyEditorForm });
    setEditorError("");
    setEditorOpen(true);
  }

  function openEditEditor(
    publication: OfficialPublicationDetail,
  ): void {
    if (
      publication.status !== "DRAFT" ||
      editorSaveLockRef.current ||
      editorSaving
    ) {
      return;
    }

    setEditorMode("edit");
    setEditorForm({
      id: publication.id,
      slug: publication.slug,
      title: publication.title,
      summary: publication.summary ?? "",
      body: publication.body,
    });
    setEditorError("");
    setSelectedId(null);
    setEditorOpen(true);
  }

  function closeEditor(): void {
    if (editorSaving || editorSaveLockRef.current) return;
    setEditorOpen(false);
    setEditorError("");
  }

  async function saveEditor(
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();

    if (editorSaving || editorSaveLockRef.current) return;

    const title = editorForm.title.trim();
    const body = editorForm.body;
    const summary = editorForm.summary.trim();

    if (!title || title.length > 240) {
      setEditorError("El titulo es obligatorio (maximo 240 caracteres).");
      return;
    }

    if (!body.trim() || body.length > 100000) {
      setEditorError(
        "El contenido es obligatorio (maximo 100000 caracteres).",
      );
      return;
    }

    if (summary.length > 1000) {
      setEditorError("El resumen supera los 1000 caracteres.");
      return;
    }

    if (
      editorMode === "create" &&
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(editorForm.slug)
    ) {
      setEditorError(
        "El slug solo admite minusculas, numeros y guiones.",
      );
      return;
    }

    editorSaveLockRef.current = true;
    setEditorSaving(true);
    setEditorError("");

    try {
      if (editorMode === "create") {
        await createOfficialPublication({
          slug: editorForm.slug,
          title,
          summary,
          body,
        });
      } else {
        if (!editorForm.id) {
          throw new Error("Identificador del borrador no disponible.");
        }

        await updateOfficialPublication(editorForm.id, {
          title,
          summary,
          body,
        });
      }

      setEditorOpen(false);
      setReloadKey((previous) => previous + 1);
    } catch (caught: unknown) {
      setEditorError(errorMessage(caught));
    } finally {
      editorSaveLockRef.current = false;
      setEditorSaving(false);
    }
  }
  async function openTagSelector(
    publication: OfficialPublicationDetail,
  ): Promise<void> {
    if (publication.status !== "DRAFT" || tagSaving || tagSaveLockRef.current) {
      return;
    }

    const requestId = ++tagRequestRef.current;

    setTagOpen(true);
    setTagLoading(true);
    setTagSaving(false);
    setTagError("");
    setTagCatalog([]);
    setTagSelected([]);
    setTagOriginal([]);
    setTagContentId(null);
    setTagSearch("");

    try {
      const [catalog, current] = await Promise.all([
        listOfficialGlobalTags(),
        getOfficialPublicationWithTags(publication.id),
      ]);

      if (requestId !== tagRequestRef.current) return;

      if (current.id !== publication.id || current.status !== "DRAFT") {
        throw new Error(
          "La publicacion ya no es un borrador editable.",
        );
      }

      const availableIds = new Set(catalog.map((tag) => tag.id));
      const existingIds = current.tags.map((relation) => relation.tag.id);

      if (
        existingIds.length > 12 ||
        existingIds.some((id) => !availableIds.has(id))
      ) {
        throw new Error(
          "No se pudo verificar completamente la seleccion existente. No se permite reemplazar etiquetas.",
        );
      }

      setTagCatalog(catalog);
      setTagSelected(existingIds);
      setTagOriginal(existingIds);
      setTagContentId(current.id);
    } catch (caught: unknown) {
      if (requestId === tagRequestRef.current) {
        setTagError(errorMessage(caught));
        setTagContentId(null);
      }
    } finally {
      if (requestId === tagRequestRef.current) {
        setTagLoading(false);
      }
    }
  }

  function closeTagSelector(): void {
    if (tagSaving || tagSaveLockRef.current) return;

    tagRequestRef.current += 1;
    setTagOpen(false);
    setTagContentId(null);
    setTagCatalog([]);
    setTagSelected([]);
    setTagOriginal([]);
    setTagError("");
    setTagSearch("");
  }

  function toggleOfficialTag(id: string): void {
    if (tagLoading || tagSaving || tagSaveLockRef.current || !tagContentId) return;

    if (!tagCatalog.some((tag) => tag.id === id)) {
      setTagError("La etiqueta no pertenece al catalogo verificado.");
      return;
    }

    if (!tagSelected.includes(id) && tagSelected.length >= 12) {
      setTagError("Puedes seleccionar un maximo de 12 etiquetas.");
      return;
    }

    setTagError("");
    setTagSelected((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  }

  async function saveOfficialTags(): Promise<void> {
    if (
      tagSaveLockRef.current ||
      tagSaving ||
      tagLoading ||
      !tagContentId
    ) {
      return;
    }

    const contentId = tagContentId;
    const catalogIds = new Set(tagCatalog.map((tag) => tag.id));
    const currentIds = [...tagSelected];

    if (
      currentIds.length > 12 ||
      new Set(currentIds).size !== currentIds.length ||
      currentIds.some((id) => !catalogIds.has(id))
    ) {
      setTagError("Seleccion de etiquetas invalida.");
      return;
    }

    const originalSet = new Set(tagOriginal);
    const changed =
      currentIds.length !== tagOriginal.length ||
      currentIds.some((id) => !originalSet.has(id));

    if (!changed) {
      closeTagSelector();
      return;
    }

    // Bloqueo inmediato: no depende del render de React.
    tagSaveLockRef.current = true;
    setTagSaving(true);
    setTagError("");

    try {
      await assignOfficialPublicationTags(contentId, currentIds);

      tagRequestRef.current += 1;
      setTagOpen(false);
      setTagContentId(null);
      setTagCatalog([]);
      setTagSelected([]);
      setTagOriginal([]);
      setTagSearch("");
      setSelectedId(null);
      setReloadKey((previous) => previous + 1);
    } catch (caught: unknown) {
      setTagError(errorMessage(caught));
    } finally {
      // Tambien se libera cuando el backend rechaza el PUT.
      tagSaveLockRef.current = false;
      setTagSaving(false);
    }
  }
  const filteredTags = tagCatalog.filter((tag) =>
    tag.name.toLocaleLowerCase("es").includes(
      tagSearch.trim().toLocaleLowerCase("es"),
    ),
  );
  function openLifecycleConfirmation(
    publication: OfficialPublicationDetail,
    action: "publish" | "archive",
  ): void {
    if (lifecycleLockRef.current || lifecycleSaving) return;

    if (
      (action === "publish" && publication.status !== "DRAFT") ||
      (action === "archive" && publication.status !== "PUBLISHED")
    ) {
      setDetailError(
        "El estado actual no permite esta operacion editorial.",
      );
      return;
    }

    setLifecycleAction({
      id: publication.id,
      title: publication.title,
      action,
    });
    setLifecycleConfirmation("");
    setLifecycleError("");
  }

  function closeLifecycleConfirmation(): void {
    if (lifecycleLockRef.current || lifecycleSaving) return;

    setLifecycleAction(null);
    setLifecycleConfirmation("");
    setLifecycleError("");
  }

  async function confirmLifecycleAction(): Promise<void> {
    if (
      !lifecycleAction ||
      lifecycleSaving ||
      lifecycleLockRef.current
    ) {
      return;
    }

    const currentAction = lifecycleAction;
    const expectedWord =
      currentAction.action === "publish" ? "PUBLICAR" : "ARCHIVAR";

    if (lifecycleConfirmation.trim() !== expectedWord) {
      setLifecycleError(
        `Escribe ${expectedWord} para confirmar la operacion.`,
      );
      return;
    }

    if (
      !detail ||
      detail.id !== currentAction.id ||
      (currentAction.action === "publish" &&
        detail.status !== "DRAFT") ||
      (currentAction.action === "archive" &&
        detail.status !== "PUBLISHED")
    ) {
      setLifecycleError(
        "El detalle ya no coincide con la operacion solicitada.",
      );
      return;
    }

    lifecycleLockRef.current = true;
    setLifecycleSaving(true);
    setLifecycleError("");

    try {
      if (currentAction.action === "publish") {
        await publishOfficialPublication(currentAction.id);
      } else {
        await archiveOfficialPublication(currentAction.id);
      }

      setLifecycleAction(null);
      setLifecycleConfirmation("");
      setSelectedId(null);
      setDetail(null);
      setReloadKey((previous) => previous + 1);
    } catch (caught: unknown) {
      setLifecycleError(errorMessage(caught));
    } finally {
      lifecycleLockRef.current = false;
      setLifecycleSaving(false);
    }
  }
  // La API ya aplica los filtros globales antes de paginar.
  const filtered = publications;

  const totalPages = Math.max(
    1,
    Math.ceil(total / OFFICIAL_PAGE_LIMIT),
  );

  const draftCount = publications.filter(
    (item) => item.status === "DRAFT",
  ).length;

  const publishedCount = publications.filter(
    (item) => item.status === "PUBLISHED",
  ).length;

  const archivedCount = publications.filter(
    (item) => item.status === "ARCHIVED",
  ).length;

  const filters: Array<{
    value: StatusFilter;
    label: string;
    count: number;
  }> = [
    { value: "ALL", label: "Todas", count: publications.length },
    { value: "DRAFT", label: "Borradores", count: draftCount },
    { value: "PUBLISHED", label: "Publicadas", count: publishedCount },
    { value: "ARCHIVED", label: "Archivadas", count: archivedCount },
  ];

  return (
    <section className="vn-official-page space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-violet-700 dark:text-violet-300">
            Gestion editorial
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
            Publicaciones oficiales
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-400">
            Administra el contenido institucional de VibeNotas de
            forma independiente de las notas privadas de los usuarios.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateEditor}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-700"
        >
          <Plus size={18} />
          Nueva publicacion
        </button>
        <button
          type="button"
          onClick={() => setReloadKey((value) => value + 1)}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm font-semibold text-violet-700 transition hover:bg-violet-100 disabled:opacity-60 dark:border-violet-400/20 dark:bg-violet-500/10 dark:text-violet-300"
        >
          <RefreshCw size={18} className={loading ? "animate-spin" : ""} />
          Actualizar
        </button>
      </div>

      <p className="text-sm text-slate-500 dark:text-slate-400">
        Estadisticas por estado de la pagina actual.
        Resultados globales para los filtros seleccionados: {loading ? "..." : total}.
      </p>

      <div className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Borradores", count: draftCount, icon: FileText },
          { label: "Publicadas", count: publishedCount, icon: BookOpen },
          { label: "Archivadas", count: archivedCount, icon: Archive },
        ].map((item) => {
          const Icon = item.icon;

          return (
            <article
              key={item.label}
              className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#1E293B]/80"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {item.label}
                </p>
                <Icon size={20} className="text-violet-600 dark:text-violet-300" />
              </div>
              <p className="mt-3 text-3xl font-bold text-slate-950 dark:text-white">
                {loading ? "..." : item.count}
              </p>
            </article>
          );
        })}
      </div>

      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#1E293B]/80">
        <div className="flex flex-col gap-4">
          <label className="relative block">
            <Search
              size={18}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <span className="sr-only">Buscar publicaciones</span>
            <input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              maxLength={120}
              placeholder="Buscar en todas las publicaciones..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-11 pr-4 text-sm text-slate-900 outline-none focus:border-violet-400 dark:border-white/10 dark:bg-white/5 dark:text-white"
            />
          </label>

          <div className="flex flex-wrap gap-2" aria-label="Filtrar por estado">
            {filters.map((item) => (
              <button
                key={item.value}
                type="button"
                aria-pressed={filter === item.value}
                onClick={() => { setFilter(item.value); setPage(1); }}
                className={`rounded-xl border px-4 py-2 text-sm font-semibold transition ${
                  filter === item.value
                    ? "border-violet-500 bg-violet-600 text-white"
                    : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
                }`}
              >
                {item.label} ({loading ? "..." : item.count})
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-200"
          >
            {error}
          </div>
        )}

        {!error && loading && (
          <p className="py-12 text-center text-sm text-slate-500">
            Cargando publicaciones oficiales...
          </p>
        )}

        {!error && !loading && filtered.length === 0 && (
          <div className="py-12 text-center">
            <BookOpen
              size={32}
              className="mx-auto text-slate-400"
              aria-hidden="true"
            />
            <p className="mt-3 text-base font-semibold text-slate-800 dark:text-white">
              {total === 0
                ? "No hay publicaciones que coincidan con los filtros"
                : "No hay resultados en esta pagina"}
            </p>
            <p className="mt-1 text-sm text-slate-500">
              {total === 0
                ? "Prueba otra busqueda o cambia el filtro de estado."
                : "Selecciona otra pagina para continuar."}
            </p>
          </div>
        )}

        {!error && !loading && filtered.length > 0 && (
          <div className="mt-5 divide-y divide-slate-100 dark:divide-white/10">
            {filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedId(item.id)}
                className="flex w-full flex-col gap-3 py-4 text-left transition hover:bg-slate-50 dark:hover:bg-white/5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="break-words font-semibold text-slate-900 dark:text-white">
                    {item.title}
                  </p>
                  <p className="mt-1 break-all text-xs text-slate-500">
                    {item.slug}
                  </p>
                  {item.summary && (
                    <p className="mt-2 line-clamp-2 text-sm text-slate-600 dark:text-slate-400">
                      {item.summary}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-3">
                  <span
                    className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusClasses[item.status]}`}
                  >
                    {statusLabels[item.status]}
                  </span>
                  <span className="text-xs text-slate-500">
                    {formatDate(item.publishedAt ?? item.createdAt)}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
        {!error && !loading && (
          <div className="mt-6 flex flex-col gap-3 border-t border-slate-200 pt-5 dark:border-white/10 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Pagina {page} de {totalPages} · {total} publicaciones en total
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:text-slate-200"
              >
                Anterior
              </button>
              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() =>
                  setPage((current) => Math.min(totalPages, current + 1))
                }
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:text-slate-200"
              >
                Siguiente
              </button>
            </div>
          </div>
        )}
      </div>

      {lifecycleAction && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/70 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="official-lifecycle-dialog"
            className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-[#1E293B]"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-violet-600 dark:text-violet-300">
                  Confirmacion editorial
                </p>
                <h2
                  id="official-lifecycle-dialog"
                  className="mt-2 text-2xl font-bold text-slate-950 dark:text-white"
                >
                  {lifecycleAction.action === "publish"
                    ? "Publicar contenido oficial"
                    : "Archivar contenido oficial"}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeLifecycleConfirmation}
                disabled={lifecycleSaving}
                aria-label="Cerrar confirmacion"
                className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-white/10"
              >
                <X size={20} />
              </button>
            </div>

            <p className="mt-5 text-sm leading-6 text-slate-600 dark:text-slate-300">
              {lifecycleAction.action === "publish"
                ? "Esta publicacion dejara de ser borrador y sera visible para los lectores autenticados cuando el backend editorial este disponible."
                : "Esta publicacion dejara de aparecer en la lectura oficial al ser archivada."}
            </p>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-white/5">
              <p className="break-words font-semibold text-slate-900 dark:text-white">
                {lifecycleAction.title}
              </p>
            </div>

            <label
              htmlFor="official-lifecycle-confirmation"
              className="mt-6 block text-sm font-semibold text-slate-700 dark:text-slate-200"
            >
              Escribe{" "}
              <strong>
                {lifecycleAction.action === "publish"
                  ? "PUBLICAR"
                  : "ARCHIVAR"}
              </strong>{" "}
              para confirmar
            </label>

            <input
              id="official-lifecycle-confirmation"
              type="text"
              autoComplete="off"
              value={lifecycleConfirmation}
              disabled={lifecycleSaving}
              onChange={(event) =>
                setLifecycleConfirmation(event.target.value)
              }
              className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none focus:border-violet-500 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-white"
            />

            {lifecycleError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-200"
              >
                {lifecycleError}
              </div>
            )}

            <div className="mt-6 flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 dark:border-white/10 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={closeLifecycleConfirmation}
                disabled={lifecycleSaving}
                className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-200"
              >
                Cancelar
              </button>

              <button
                type="button"
                onClick={() => void confirmLifecycleAction()}
                disabled={
                  lifecycleSaving ||
                  lifecycleConfirmation.trim() !==
                    (lifecycleAction.action === "publish"
                      ? "PUBLICAR"
                      : "ARCHIVAR")
                }
                className={`rounded-xl px-6 py-3 text-sm font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  lifecycleAction.action === "publish"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-amber-600 hover:bg-amber-700"
                }`}
              >
                {lifecycleSaving
                  ? "Procesando..."
                  : lifecycleAction.action === "publish"
                    ? "Confirmar publicacion"
                    : "Confirmar archivado"}
              </button>
            </div>
          </div>
        </div>
      )}
      {tagOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="official-tags-dialog"
            className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-[#1E293B]"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-violet-600 dark:text-violet-300">
                  Etiquetas globales
                </p>
                <h2
                  id="official-tags-dialog"
                  className="mt-2 text-2xl font-bold text-slate-950 dark:text-white"
                >
                  Gestionar etiquetas oficiales
                </h2>
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                  Las etiquetas personales no se muestran aqui.
                </p>
              </div>

              <button
                type="button"
                aria-label="Cerrar etiquetas"
                onClick={closeTagSelector}
                disabled={tagSaving}
                className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-white/10"
              >
                <X size={20} />
              </button>
            </div>

            {tagLoading && (
              <p className="mt-8 text-sm text-slate-500" role="status">
                Verificando catalogo global y etiquetas asignadas...
              </p>
            )}

            {tagError && (
              <div
                role="alert"
                className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-200"
              >
                {tagError}
              </div>
            )}

            {!tagLoading && tagContentId && (
              <>
                <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <label className="relative block flex-1">
                    <span className="sr-only">Buscar etiquetas globales</span>
                    <Search
                      size={17}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      type="search"
                      value={tagSearch}
                      disabled={tagSaving}
                      onChange={(event) => setTagSearch(event.target.value)}
                      placeholder="Buscar etiqueta..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
                    />
                  </label>
                  <span className="text-sm font-semibold text-violet-700 dark:text-violet-300">
                    {tagSelected.length} / 12 seleccionadas
                  </span>
                </div>

                <div className="mt-5 max-h-72 space-y-2 overflow-y-auto">
                  {filteredTags.length === 0 && (
                    <p className="py-6 text-center text-sm text-slate-500">
                      No hay etiquetas globales para mostrar.
                    </p>
                  )}

                  {filteredTags.map((tag) => {
                    const selected = tagSelected.includes(tag.id);
                    const atLimit = tagSelected.length >= 12;

                    return (
                      <label
                        key={tag.id}
                        className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 p-3 transition hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/5"
                      >
                        <input
                          type="checkbox"
                          checked={selected}
                          disabled={tagSaving || (!selected && atLimit)}
                          onChange={() => toggleOfficialTag(tag.id)}
                          className="h-4 w-4 accent-violet-600"
                        />
                        <span
                          aria-hidden="true"
                          className="h-5 w-5 shrink-0 rounded-full border border-black/10"
                          style={{ backgroundColor: tag.color }}
                        />
                        <span className="break-words text-sm font-medium text-slate-800 dark:text-slate-200">
                          {tag.name}
                        </span>
                      </label>
                    );
                  })}
                </div>

                <div className="mt-6 flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 dark:border-white/10 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={closeTagSelector}
                    disabled={tagSaving}
                    className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-200"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => void saveOfficialTags()}
                    disabled={tagSaving}
                    className="rounded-xl bg-violet-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-violet-700 disabled:opacity-60"
                  >
                    {tagSaving ? "Guardando..." : "Guardar etiquetas"}
                  </button>
                </div>
              </>
            )}

            {!tagLoading && !tagContentId && (
              <div className="mt-6 text-right">
                <button
                  type="button"
                  onClick={closeTagSelector}
                  className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 dark:border-white/10 dark:text-slate-200"
                >
                  Cerrar
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {editorOpen && (
        <div
          className="vn-official-editor-overlay fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="official-editor-dialog"
            className="vn-official-editor-modal max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-[#1E293B]"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-violet-600 dark:text-violet-300">
                  Gestion editorial
                </p>
                <h2
                  id="official-editor-dialog"
                  className="mt-2 text-2xl font-bold text-slate-950 dark:text-white"
                >
                  {editorMode === "create"
                    ? "Nueva publicacion oficial"
                    : "Editar borrador"}
                </h2>
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                  {editorMode === "create"
                    ? "La publicacion se guardara como borrador."
                    : "Solo los borradores pueden modificarse."}
                </p>
              </div>

              <button
                type="button"
                onClick={closeEditor}
                disabled={editorSaving}
                aria-label="Cerrar formulario"
                className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-white/10"
              >
                <X size={20} />
              </button>
            </div>

            <form
              onSubmit={(event) => void saveEditor(event)}
              className="mt-6 space-y-5"
            >
              <div>
                <label
                  htmlFor="official-title"
                  className="mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-200"
                >
                  Titulo *
                </label>
                <input
                  id="official-title"
                  type="text"
                  required
                  maxLength={240}
                  disabled={editorSaving}
                  value={editorForm.title}
                  onChange={(event) =>
                    setEditorForm((previous) => ({
                      ...previous,
                      title: event.target.value,
                    }))
                  }
                  placeholder="Titulo de la publicacion"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none focus:border-violet-500 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="official-slug"
                  className="mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-200"
                >
                  Slug *
                </label>
                <input
                  id="official-slug"
                  type="text"
                  required
                  maxLength={160}
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  disabled={editorSaving || editorMode === "edit"}
                  value={editorForm.slug}
                  onChange={(event) =>
                    setEditorForm((previous) => ({
                      ...previous,
                      slug: event.target.value,
                    }))
                  }
                  placeholder="ejemplo-publicacion-oficial"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none focus:border-violet-500 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
                <p className="mt-2 text-xs text-slate-500">
                  {editorMode === "edit"
                    ? "El slug no puede modificarse despues de crear la publicacion."
                    : "Usa minusculas, numeros y guiones, sin espacios."}
                </p>
              </div>

              <div>
                <label
                  htmlFor="official-summary"
                  className="mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-200"
                >
                  Resumen (opcional)
                </label>
                <textarea
                  id="official-summary"
                  rows={3}
                  maxLength={1000}
                  disabled={editorSaving}
                  value={editorForm.summary}
                  onChange={(event) =>
                    setEditorForm((previous) => ({
                      ...previous,
                      summary: event.target.value,
                    }))
                  }
                  placeholder="Una descripcion breve de la publicacion"
                  className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none focus:border-violet-500 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
                <p className="mt-1 text-right text-xs text-slate-500">
                  {editorForm.summary.length}/1000
                </p>
              </div>

              <div>
                <label
                  htmlFor="official-body"
                  className="mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-200"
                >
                  Contenido *
                </label>
                <textarea
                  id="official-body"
                  required
                  rows={10}
                  maxLength={100000}
                  disabled={editorSaving}
                  value={editorForm.body}
                  onChange={(event) =>
                    setEditorForm((previous) => ({
                      ...previous,
                      body: event.target.value,
                    }))
                  }
                  placeholder="Escribe aqui el contenido oficial..."
                  className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-7 text-slate-900 outline-none focus:border-violet-500 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
                <p className="mt-1 text-right text-xs text-slate-500">
                  {editorForm.body.length}/100000
                </p>
              </div>

              {editorError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-200"
                >
                  {editorError}
                </div>
              )}

              <div className="flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 dark:border-white/10 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeEditor}
                  disabled={editorSaving}
                  className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={editorSaving}
                  className="rounded-xl bg-violet-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {editorSaving
                    ? "Guardando..."
                    : editorMode === "create"
                      ? "Crear borrador"
                      : "Guardar cambios"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {selectedId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="official-detail-title"
            className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-[#1E293B]"
          >
            <div className="flex items-start justify-between gap-4">
              <h2
                id="official-detail-title"
                className="text-xl font-bold text-slate-950 dark:text-white"
              >
                Detalle de publicacion oficial
              </h2>

              <button
                type="button"
                aria-label="Cerrar detalle"
                onClick={() => setSelectedId(null)}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X size={20} />
              </button>
            </div>

            {detailLoading && (
              <p className="py-8 text-sm text-slate-500">
                Cargando detalle...
              </p>
            )}

            {detailError && (
              <p role="alert" className="mt-5 text-sm text-red-600">
                {detailError}
              </p>
            )}

            {!detailLoading && !detailError && detail && (
              <div className="mt-6 space-y-4">
                <span
                  className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${statusClasses[detail.status]}`}
                >
                  {statusLabels[detail.status]}
                </span>

                {detail.status === "DRAFT" && (
                  <button
                    type="button"
                    onClick={() => openEditEditor(detail)}
                    className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-violet-700"
                  >
                    <Pencil size={16} />
                    Editar borrador
                  </button>
                )}
                {detail.status === "DRAFT" && (
                  <button
                    type="button"
                    onClick={() => void openTagSelector(detail)}
                    className="inline-flex items-center gap-2 rounded-xl border border-violet-200 bg-violet-50 px-4 py-2 text-sm font-semibold text-violet-700 transition hover:bg-violet-100 dark:border-violet-400/20 dark:bg-violet-500/10 dark:text-violet-300"
                  >
                    <Tag size={16} />
                    Gestionar etiquetas
                  </button>
                )}
                {detail.status === "DRAFT" && (
                  <button
                    type="button"
                    onClick={() =>
                      openLifecycleConfirmation(detail, "publish")
                    }
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700"
                  >
                    <BookOpen size={16} />
                    Publicar
                  </button>
                )}

                {detail.status === "PUBLISHED" && (
                  <button
                    type="button"
                    onClick={() =>
                      openLifecycleConfirmation(detail, "archive")
                    }
                    className="inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-800 transition hover:bg-amber-100 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300"
                  >
                    <Archive size={16} />
                    Archivar
                  </button>
                )}
                <h3 className="text-2xl font-bold text-slate-950 dark:text-white">
                  {detail.title}
                </h3>

                <p className="break-all text-sm text-slate-500">
                  {detail.slug}
                </p>

                {detail.summary && (
                  <p className="text-base text-slate-600 dark:text-slate-300">
                    {detail.summary}
                  </p>
                )}

                <div className="whitespace-pre-wrap break-words rounded-2xl border border-slate-200 bg-slate-50 p-5 text-sm leading-7 text-slate-800 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
                  {detail.body}
                </div>

                <p className="text-xs text-slate-500">
                  Creada: {formatDate(detail.createdAt)}
                  {" · "}
                  Actualizada: {formatDate(detail.updatedAt)}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}