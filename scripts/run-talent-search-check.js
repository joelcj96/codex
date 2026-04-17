(async () => {
  const rand = Math.floor(Math.random() * 1_000_000_000);
  const employerEmail = `search-check-employer-${rand}@example.com`;

  const register = await fetch('http://localhost:4000/api/v1/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: employerEmail,
      password: 'TestPassword123!',
      displayName: 'Search Check Employer',
      role: 'EMPLOYER',
    }),
  });

  const registerJson = await register.json();
  const token = registerJson?.data?.accessToken;

  if (!token) {
    console.error('Failed to register employer for search checks');
    console.error(JSON.stringify(registerJson));
    process.exit(1);
  }

  const queries = ['Search Name Alpha', 'Nairobi', 'Kenya', 'CourseSearchAlpha'];

  for (const q of queries) {
    const res = await fetch(
      'http://localhost:4000/api/v1/talent?q=' + encodeURIComponent(q),
      { headers: { Authorization: 'Bearer ' + token } },
    );

    const json = await res.json();
    const items = json?.data?.talent ?? [];
    const found = items.some((u) => u.displayName === 'Search Name Alpha');

    console.log(`Q=${q} STATUS=${res.status} ITEMS=${items.length} FOUND_TARGET=${found}`);
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
