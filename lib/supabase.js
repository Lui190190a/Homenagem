function getSupabaseConfig() {
  const projectUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!projectUrl || !serviceRoleKey) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }
  return { projectUrl: projectUrl.replace(/\/+$/, ""), serviceRoleKey };
}

async function supabaseRequest(path, options) {
  const { projectUrl, serviceRoleKey } = getSupabaseConfig();
  const response = await fetch(projectUrl + "/rest/v1/" + path, {
    ...options,
    headers: {
      apikey: serviceRoleKey,
      Authorization: "Bearer " + serviceRoleKey,
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(options && options.headers)
    }
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error("Supabase request failed (" + response.status + "): " + detail);
  }

  // Com "Prefer: return=minimal" o Supabase responde sem corpo.
  const text = await response.text();
  return text ? JSON.parse(text) : [];
}

module.exports = { supabaseRequest };
