const { supabaseRequest } = require("../lib/supabase");
const { hasEditorSession } = require("../lib/editor-auth");

function sameOrigin(request) {
  const origin = request.headers.origin;
  const host = request.headers.host;
  if (!origin || !host) return false;
  try { return new URL(origin).host === host; } catch { return false; }
}

function validId(value) {
  return typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value);
}

function validName(value) {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= 80;
}

function validTarget(type, personId) {
  if (!["home", "envelope", "gate", "letter"].includes(type)) return false;
  if (type === "home") return personId === null;
  return typeof personId === "string" && /^[a-z0-9][a-z0-9-]{0,79}$/i.test(personId);
}

function validPlacement(input) {
  return validTarget(input.targetType, input.personId)
    && ["behind", "front"].includes(input.layer)
    && Number.isFinite(input.x) && input.x >= 0 && input.x <= 100
    && Number.isFinite(input.y) && input.y >= 0 && input.y <= 100
    && Number.isFinite(input.width) && input.width >= 1 && input.width <= 100
    && Number.isFinite(input.rotation) && input.rotation >= -180 && input.rotation <= 180
    && Number.isInteger(input.zIndex) && input.zIndex >= -20 && input.zIndex <= 20;
}

function publicUrl(path) {
  const base = process.env.SUPABASE_URL.replace(/\/+$/, "");
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  return base + "/storage/v1/object/public/site-stickers/" + encodedPath;
}

module.exports = async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");

  if (request.method === "GET") {
    try {
      const [assets, placements] = await Promise.all([
        supabaseRequest("site_sticker_assets?select=id,name,object_path,created_at&order=created_at.desc"),
        supabaseRequest("site_sticker_placements?select=id,asset_id,target_type,person_id,layer,x,y,width,rotation,z_index&order=z_index.asc,created_at.asc")
      ]);
      const assetMap = new Map(assets.map((asset) => [asset.id, asset]));
      return response.status(200).json({
        assets: assets.map((asset) => ({ id: asset.id, name: asset.name, url: publicUrl(asset.object_path) })),
        placements: placements.map((placement) => {
          const asset = assetMap.get(placement.asset_id);
          return asset ? {
            id: placement.id,
            assetId: placement.asset_id,
            name: asset.name,
            url: publicUrl(asset.object_path),
            targetType: placement.target_type,
            personId: placement.person_id,
            layer: placement.layer,
            x: Number(placement.x),
            y: Number(placement.y),
            width: Number(placement.width),
            rotation: Number(placement.rotation),
            zIndex: placement.z_index
          } : null;
        }).filter(Boolean)
      });
    } catch (error) {
      console.error("GET /api/decorations failed:", error);
      return response.status(503).json({ error: "As decorações ainda não estão disponíveis." });
    }
  }

  if (!["POST", "PATCH", "DELETE"].includes(request.method)) {
    response.setHeader("Allow", "GET, POST, PATCH, DELETE");
    return response.status(405).json({ error: "Método não permitido." });
  }
  if (!sameOrigin(request)) return response.status(403).json({ error: "Origem inválida." });
  if (!hasEditorSession(request)) return response.status(401).json({ error: "Entre na área de edição." });

  try {
    const input = request.body || {};
    if (request.method === "POST" && input.action === "asset") {
      if (!validName(input.name) || typeof input.path !== "string"
        || !/^assets\/[0-9a-f-]{36}\.png$/i.test(input.path)) {
        return response.status(400).json({ error: "Figurinha inválida." });
      }
      const rows = await supabaseRequest("site_sticker_assets", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ name: input.name.trim(), object_path: input.path })
      });
      const asset = rows[0];
      return response.status(201).json({
        asset: { id: asset.id, name: asset.name, url: publicUrl(asset.object_path) }
      });
    }

    if (request.method === "POST" && input.action === "placement") {
      if (!validId(input.assetId) || !validPlacement(input)) {
        return response.status(400).json({ error: "Posição inválida." });
      }
      const rows = await supabaseRequest("site_sticker_placements", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          asset_id: input.assetId,
          target_type: input.targetType,
          person_id: input.personId,
          layer: input.layer,
          x: input.x,
          y: input.y,
          width: input.width,
          rotation: input.rotation,
          z_index: input.zIndex
        })
      });
      return response.status(201).json({ id: rows[0].id });
    }

    if (request.method === "PATCH") {
      if (!validId(input.id) || !validPlacement(input)) {
        return response.status(400).json({ error: "Posição inválida." });
      }
      await supabaseRequest("site_sticker_placements?id=eq." + encodeURIComponent(input.id), {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          target_type: input.targetType, person_id: input.personId,
          layer: input.layer, x: input.x, y: input.y,
          width: input.width, rotation: input.rotation, z_index: input.zIndex
        })
      });
      return response.status(200).json({ saved: true });
    }

    if (request.method === "DELETE") {
      if (!validId(input.id)) return response.status(400).json({ error: "Figurinha inválida." });
      await supabaseRequest("site_sticker_placements?id=eq." + encodeURIComponent(input.id), {
        method: "DELETE",
        headers: { Prefer: "return=representation" }
      });
      return response.status(200).json({ removed: true });
    }

    return response.status(400).json({ error: "Ação inválida." });
  } catch (error) {
    console.error(request.method + " /api/decorations failed:", error);
    return response.status(500).json({ error: "Não foi possível salvar a decoração." });
  }
};