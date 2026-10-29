export default async function (ctx) {
  const query = String(ctx.input?.query ?? '').trim().toLowerCase();

  const fetchPage = async (cursor, limit) => {
    const args = { limit, types: 'public_channel,private_channel' };
    if (cursor) args.cursor = cursor;
    const res = await fastn.connector.slack.listConversationsList(args);
    const data = res?.output?.data ?? res?.output ?? res;
    const items = Array.isArray(data?.channels) ? data.channels : (Array.isArray(data) ? data : []);
    return { items, cursor: data?.response_metadata?.next_cursor || null };
  };

  // The field declares searchable:true, so the caller stops filtering locally
  // and this flow owns it. Slack has no server-side channel search, so a query
  // sweeps several large pages and returns one filtered page — otherwise a
  // 10-item page would almost never contain the match the user typed.
  if (query) {
    const matched = [];
    let cursor = null;
    for (let page = 0; page < 5; page++) {
      const { items, cursor: next } = await fetchPage(cursor, 200);
      for (const c of items) {
        if (c?.id != null && String(c?.name ?? '').toLowerCase().includes(query)) {
          matched.push({ label: c.name, value: c.id });
        }
      }
      if (!next || matched.length >= 50) break;
      cursor = next;
    }
    return { options: matched.slice(0, 50), cursor: null };
  }

  const { items, cursor } = await fetchPage(
    ctx.input?.cursor,
    ctx.input?.limit != null ? ctx.input.limit : 100,
  );
  const options = items
    .map((c) => ({ label: c?.name, value: c?.id }))
    .filter((o) => o.value != null);

  return { options, cursor };
}
