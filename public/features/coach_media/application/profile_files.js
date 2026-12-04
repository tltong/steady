function withDeadline(operation, timeout) {
  let timer;
  return Promise.race([
    Promise.resolve().then(operation),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error("File request timed out."), { code: "steady/timeout" })), timeout);
    }),
  ]).finally(() => clearTimeout(timer));
}

export async function readProfileFiles(slots, { read, download, generations, makeUrl = value => value }, timeout = {}) {
  const readMs = timeout.read ?? 5000;
  const downloadMs = timeout.download ?? 12000;
  const [files, jobs] = await Promise.all([
    Promise.all(slots.map(async slot => {
      let record;
      try {
        record = await withDeadline(() => read(slot), readMs);
      } catch {
        return [slot, { exists: null, url: null, failed: true }];
      }
      if (!record?.path) return [slot, { exists: false, url: null }];
      try {
        const data = await withDeadline(() => download(record.path, slot, record), downloadMs);
        const url = makeUrl(data);
        return [slot, { exists: true, url }];
      } catch (error) {
        const reasons = {
          "storage/object-not-found": "missing",
          "storage/unauthorized": "permission",
          "storage/unauthenticated": "permission",
          "steady/invalid-file": "invalid",
          "steady/timeout": "timeout",
        };
        return [slot, { exists: true, url: null, failed: true, reason: reasons[error?.code] ?? "unknown" }];
      }
    })),
    withDeadline(generations, readMs).catch(() => null),
  ]);
  return { files: Object.fromEntries(files), jobs };
}
