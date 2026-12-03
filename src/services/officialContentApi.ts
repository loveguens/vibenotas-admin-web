import api from "./api";

export type OfficialContentStatus =
  | "DRAFT"
  | "PUBLISHED"
  | "ARCHIVED";

export type OfficialPublicationSummary = {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  status: OfficialContentStatus;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type OfficialPublicationDetail =
  OfficialPublicationSummary & {
    body: string;
  };

type OfficialListResponse = {
  success: boolean;
  data?: {
    scope?: string;
    publications?: OfficialPublicationSummary[];
    total?: number;
    page?: number;
    limit?: number;
  };
};

export type OfficialPublicationPage = {
  publications: OfficialPublicationSummary[];
  total: number;
  page: number;
  limit: number;
};

type OfficialDetailResponse = {
  success: boolean;
  data?: {
    scope?: string;
    publication?: OfficialPublicationDetail;
  };
};

export async function listOfficialPublications(
  page = 1,
  limit = 20,
  status: OfficialContentStatus | "ALL" = "ALL",
  search = "",
): Promise<OfficialPublicationPage> {
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 50
  ) {
    throw new Error("Paginacion oficial invalida.");
  }

  if (
    !["ALL", "DRAFT", "PUBLISHED", "ARCHIVED"].includes(status)
  ) {
    throw new Error("Filtro de estado oficial invalido.");
  }

  if (typeof search !== "string" || search.length > 120) {
    throw new Error("Busqueda oficial invalida.");
  }

  const response = await api.get<OfficialListResponse>(
    "/admin/official-content",
    { params: { page, limit, status, search: search.trim() } },
  );

  const result = response.data;
  const data = result?.data;

  if (
    result?.success !== true ||
    data?.scope !== "official" ||
    !Array.isArray(data.publications) ||
    !Number.isSafeInteger(data.total) ||
    (data.total ?? -1) < 0 ||
    data.page !== page ||
    data.limit !== limit ||
    data.publications.length > limit
  ) {
    throw new Error(
      "El backend no confirmo la paginacion oficial.",
    );
  }

  return {
    publications: data.publications,
    total: data.total as number,
    page,
    limit,
  };
}

export async function getOfficialPublication(
  id: string,
): Promise<OfficialPublicationDetail> {
  const response = await api.get<OfficialDetailResponse>(
    `/admin/official-content/${encodeURIComponent(id)}`,
  );

  const result = response.data;

  if (
    result?.success !== true ||
    result.data?.scope !== "official" ||
    !result.data.publication ||
    result.data.publication.id !== id
  ) {
    throw new Error(
      "El backend no confirmo el detalle de la publicacion oficial.",
    );
  }

  return result.data.publication;
}

export type CreateOfficialPublicationInput = {
  slug: string;
  title: string;
  summary?: string;
  body: string;
};

export type UpdateOfficialPublicationInput = {
  title?: string;
  summary?: string | null;
  body?: string;
};

type OfficialMutationResponse = {
  success: boolean;
  data?: {
    scope?: string;
    publication?: OfficialPublicationDetail;
  };
  message?: string;
};

function validateTitle(value: string): string {
  const title = value.trim();

  if (!title || title.length > 240) {
    throw new Error(
      "El titulo debe contener entre 1 y 240 caracteres.",
    );
  }

  return title;
}

function validateBody(value: string): string {
  if (!value.trim() || value.length > 100000) {
    throw new Error(
      "El contenido debe contener entre 1 y 100000 caracteres.",
    );
  }

  return value;
}

function validateSummary(
  value: string | null | undefined,
): string | null | undefined {
  if (value === undefined || value === null) {
    return value;
  }

  const summary = value.trim();

  if (summary.length > 1000) {
    throw new Error(
      "El resumen no puede superar los 1000 caracteres.",
    );
  }

  return summary;
}

function validateSlug(value: string): string {
  const slug = value.trim();

  if (
    slug.length > 160 ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
  ) {
    throw new Error(
      "El slug debe tener hasta 160 caracteres: letras minusculas, numeros y guiones.",
    );
  }

  return slug;
}

function requireMutationPublication(
  payload: OfficialMutationResponse,
): OfficialPublicationDetail {
  const publication = payload.data?.publication;

  if (
    payload.success !== true ||
    payload.data?.scope !== "official" ||
    !publication ||
    typeof publication.id !== "string" ||
    !publication.id
  ) {
    throw new Error(
      "El backend no confirmo la operacion editorial.",
    );
  }

  return publication;
}

export async function createOfficialPublication(
  input: CreateOfficialPublicationInput,
): Promise<OfficialPublicationDetail> {
  const body: CreateOfficialPublicationInput = {
    slug: validateSlug(input.slug),
    title: validateTitle(input.title),
    body: validateBody(input.body),
  };

  const summary = validateSummary(input.summary);

  if (summary !== undefined && summary !== null) {
    body.summary = summary;
  }

  const response = await api.post<OfficialMutationResponse>(
    "/admin/official-content",
    body,
  );

  const publication = requireMutationPublication(response.data);

  if (publication.status !== "DRAFT") {
    throw new Error(
      "La respuesta no confirma un borrador oficial.",
    );
  }

  return publication;
}

export async function updateOfficialPublication(
  id: string,
  input: UpdateOfficialPublicationInput,
): Promise<OfficialPublicationDetail> {
  if (!id || !id.trim()) {
    throw new Error("Identificador de publicacion obligatorio.");
  }

  const body: UpdateOfficialPublicationInput = {};

  if (input.title !== undefined) {
    body.title = validateTitle(input.title);
  }

  if (input.body !== undefined) {
    body.body = validateBody(input.body);
  }

  if (input.summary !== undefined) {
    body.summary = validateSummary(input.summary);
  }

  if (Object.keys(body).length === 0) {
    throw new Error(
      "Debes modificar al menos un campo del borrador.",
    );
  }

  const response = await api.patch<OfficialMutationResponse>(
    `/admin/official-content/${encodeURIComponent(id)}`,
    body,
  );

  const publication = requireMutationPublication(response.data);

  if (publication.id !== id) {
    throw new Error(
      "La respuesta no corresponde a la publicacion editada.",
    );
  }

  return publication;
}

export type OfficialGlobalTag = {
  id: string;
  name: string;
  color: string;
};

export type OfficialPublicationTagRelation = {
  tag: OfficialGlobalTag;
};

export type OfficialPublicationDetailWithTags =
  OfficialPublicationDetail & {
    tags: OfficialPublicationTagRelation[];
  };

type OfficialGlobalTagsResponse = {
  success: boolean;
  message?: string;
  data?: {
    scope?: string;
    etiquetas?: Array<{
      id: string;
      nombre: string;
      color: string;
      eliminado_en?: string | null;
    }>;
  };
};

type OfficialTagsMutationResponse = {
  success: boolean;
  message?: string;
  data?: {
    scope?: string;
    contentId?: string;
    tagIds?: string[];
    total?: number;
  };
};

const officialUuidV4Pattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validateOfficialUuid(value: string): string {
  if (!officialUuidV4Pattern.test(value)) {
    throw new Error(
      "El identificador debe ser un UUID version 4 valido.",
    );
  }

  return value;
}

function validateOfficialGlobalTag(
  tag: unknown,
): tag is OfficialGlobalTag {
  if (typeof tag !== "object" || tag === null) {
    return false;
  }

  const candidate = tag as Partial<OfficialGlobalTag>;

  return (
    typeof candidate.id === "string" &&
    officialUuidV4Pattern.test(candidate.id) &&
    typeof candidate.name === "string" &&
    candidate.name.trim().length > 0 &&
    typeof candidate.color === "string" &&
    /^#[0-9a-f]{6}$/i.test(candidate.color)
  );
}

export async function listOfficialGlobalTags(): Promise<
  OfficialGlobalTag[]
> {
  const response = await api.get<OfficialGlobalTagsResponse>(
    "/admin/tags",
  );

  const payload = response.data;
  const items = payload.data?.etiquetas;

  if (
    payload.success !== true ||
    payload.data?.scope !== "global" ||
    !Array.isArray(items)
  ) {
    throw new Error(
      "El backend no confirmo el catalogo de etiquetas globales.",
    );
  }

  const tags: OfficialGlobalTag[] = [];
  const seen = new Set<string>();

  for (const item of items) {
    if (item.eliminado_en != null) {
      throw new Error(
        "El catalogo contiene una etiqueta eliminada.",
      );
    }

    const tag: OfficialGlobalTag = {
      id: item.id,
      name: item.nombre,
      color: item.color,
    };

    if (!validateOfficialGlobalTag(tag) || seen.has(tag.id)) {
      throw new Error(
        "El catalogo global contiene etiquetas invalidas o duplicadas.",
      );
    }

    seen.add(tag.id);
    tags.push(tag);
  }

  return tags;
}

export async function getOfficialPublicationWithTags(
  id: string,
): Promise<OfficialPublicationDetailWithTags> {
  validateOfficialUuid(id);

  const publication = await getOfficialPublication(id);

  const candidate = publication as OfficialPublicationDetail & {
    tags?: unknown;
  };

  if (!Array.isArray(candidate.tags)) {
    throw new Error(
      "El backend aun no proporciona las etiquetas oficiales asignadas.",
    );
  }

  const seen = new Set<string>();

  for (const relation of candidate.tags) {
    if (
      typeof relation !== "object" ||
      relation === null ||
      !("tag" in relation) ||
      !validateOfficialGlobalTag(relation.tag) ||
      seen.has(relation.tag.id)
    ) {
      throw new Error(
        "Las etiquetas de la publicacion tienen un formato invalido.",
      );
    }

    seen.add(relation.tag.id);
  }

  return candidate as OfficialPublicationDetailWithTags;
}

export async function assignOfficialPublicationTags(
  contentId: string,
  tagIds: string[],
): Promise<string[]> {
  validateOfficialUuid(contentId);

  if (
    !Array.isArray(tagIds) ||
    tagIds.length > 12 ||
    new Set(tagIds).size !== tagIds.length
  ) {
    throw new Error(
      "Selecciona un maximo de 12 etiquetas distintas.",
    );
  }

  for (const tagId of tagIds) {
    validateOfficialUuid(tagId);
  }

  const response = await api.put<OfficialTagsMutationResponse>(
    `/admin/official-content/${encodeURIComponent(contentId)}/tags`,
    { tagIds },
  );

  const payload = response.data;
  const result = payload.data;

  if (
    payload.success !== true ||
    result?.scope !== "official" ||
    result.contentId !== contentId ||
    !Array.isArray(result.tagIds) ||
    result.total !== tagIds.length ||
    result.tagIds.length !== tagIds.length ||
    new Set(result.tagIds).size !== tagIds.length ||
    !tagIds.every((id) => result.tagIds?.includes(id))
  ) {
    throw new Error(
      "El backend no confirmo las etiquetas asignadas.",
    );
  }

  return result.tagIds;
}

export async function publishOfficialPublication(
  id: string,
): Promise<OfficialPublicationDetail> {
  validateOfficialUuid(id);

  const response = await api.post<OfficialMutationResponse>(
    `/admin/official-content/${encodeURIComponent(id)}/publish`,
  );

  const publication = requireMutationPublication(response.data);

  if (
    publication.id !== id ||
    publication.status !== "PUBLISHED" ||
    !publication.publishedAt
  ) {
    throw new Error(
      "El backend no confirmo que la publicacion este publicada.",
    );
  }

  return publication;
}

export async function archiveOfficialPublication(
  id: string,
): Promise<OfficialPublicationDetail> {
  validateOfficialUuid(id);

  const response = await api.post<OfficialMutationResponse>(
    `/admin/official-content/${encodeURIComponent(id)}/archive`,
  );

  const publication = requireMutationPublication(response.data);

  if (
    publication.id !== id ||
    publication.status !== "ARCHIVED"
  ) {
    throw new Error(
      "El backend no confirmo que la publicacion este archivada.",
    );
  }

  return publication;
}
