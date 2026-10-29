export default async function (ctx) {
  const query = String(ctx.input?.query ?? '').trim().toLowerCase();

  const fetchPage = async (cursor, limit) => {
    const args = { limit };
    if (cursor) args.cursor = cursor;
    const res = await fastn.connector.slack.listUsersList(args);
    const data = res?.output?.data ?? res?.output ?? res;
    const items = Array.isArray(data?.members) ? data.members : (Array.isArray(data) ? data : []);
    return { items, cursor: data?.response_metadata?.next_cursor || null };
  };

  const label = (u) => u?.profile?.real_name || u?.real_name || u?.name;
  const live = (u) => u?.deleted !== true;

  // searchable:true means this flow owns filtering — see slack-channels.
  if (query) {
    const matched = [];
    let cursor = null;
    for (let page = 0; page < 5; page++) {
      const { items, cursor: next } = await fetchPage(cursor, 200);
      for (const u of items) {
        if (u?.id != null && live(u) && String(label(u) ?? '').toLowerCase().includes(query)) {
          matched.push({ label: label(u), value: u.id });
        }
      }
      if (!next || matched.length >= 50) break;
      cursor = next;
    }
    return { options: matched.slice(0, 50), cursor: null };
  }

  const { items, cursor } = await fetchPage(
    ctx.input?.cursor,
    ctx.input?.limit != null ? ctx.input.limit : 200,
  );
  const options = items
    .filter(live)
    .map((u) => ({ label: label(u), value: u?.id }))
    .filter((o) => o.value != null);

  return { options, cursor };
}
