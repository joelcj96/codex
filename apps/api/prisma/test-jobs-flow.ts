/**
 * Jobs Flow Test
 * ==============
 * 1. Creates an employer account (or logs in)
 * 2. Admin upgrades them to EMPLOYER role
 * 3. Employer posts a job
 * 4. Student sees the job with employer info
 * 5. Student applies and contacts employer
 * Run: npx tsx prisma/test-jobs-flow.ts
 */

const API = 'http://localhost:4000/api/v1';

async function post(path: string, body: object, token?: string) {
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() as any };
}

async function patch(path: string, body: object, token?: string) {
  const res = await fetch(`${API}${path}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() as any };
}

async function get(path: string, token?: string) {
  const res = await fetch(`${API}${path}`, {
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  return { status: res.status, data: await res.json() as any };
}

async function main() {
  console.log('\n🧪 JOBS FLOW TEST\n' + '─'.repeat(50));

  // 1. Admin login
  console.log('1. Admin login...');
  const adminLogin = await post('/auth/login', { email: 'joel@gmail.com', password: 'joelantita1996' });
  const adminToken = adminLogin.data?.data?.accessToken ?? '';
  if (!adminToken) { console.log('   ❌ Admin login failed'); process.exit(1); }
  console.log('   ✅ Admin logged in');

  // 2. Register employer
  console.log('\n2. Setting up employer account...');
  let employerToken = '';
  let employerId = '';

  const empReg = await post('/auth/register', {
    email: 'employer@test.com', password: 'Employer1234!', displayName: 'TechCorp HR',
  });
  if (empReg.status === 201) {
    employerToken = empReg.data?.data?.accessToken ?? '';
    employerId = empReg.data?.data?.user?.id ?? '';
    console.log('   ✅ Employer registered');
  } else {
    const empLogin = await post('/auth/login', { email: 'employer@test.com', password: 'Employer1234!' });
    employerToken = empLogin.data?.data?.accessToken ?? '';
    console.log('   ✅ Employer logged in (existing account)');
  }

  // Get employer ID from admin user list
  if (!employerId) {
    const usersRes = await get('/admin/users?search=employer@test.com', adminToken);
    const users = usersRes.data?.data?.users ?? [];
    employerId = users[0]?.id ?? '';
    console.log(`   Employer ID: ${employerId}`);
  }

  // 3. Admin upgrades employer role
  console.log('\n3. Upgrading to EMPLOYER role...');
  if (employerId) {
    const roleRes = await patch(`/admin/users/${employerId}`, { role: 'EMPLOYER' }, adminToken);
    if (roleRes.status === 200) {
      console.log('   ✅ Role upgraded to EMPLOYER');
      // Re-login to get fresh token with EMPLOYER role
      const reLogin = await post('/auth/login', { email: 'employer@test.com', password: 'Employer1234!' });
      employerToken = reLogin.data?.data?.accessToken ?? employerToken;
    } else {
      console.log(`   ⚠️  Role upgrade: ${roleRes.status} — ${JSON.stringify(roleRes.data)}`);
    }
  }

  // 4. Post a job
  console.log('\n4. Employer posting a job...');
  const jobRes = await post('/jobs', {
    title: 'Junior JavaScript Developer',
    description: 'We are looking for a passionate JavaScript developer to join our team. You will work on exciting web projects using React and Node.js. Remote-friendly, great team culture.',
    skills: ['JavaScript', 'React', 'Node.js', 'TypeScript'],
    salaryRange: '$50k–$80k',
    location: 'Remote',
    type: 'REMOTE',
  }, employerToken);

  if (jobRes.status !== 201) {
    console.log(`   ❌ Job post failed: ${jobRes.status} — ${JSON.stringify(jobRes.data)}`);
    process.exit(1);
  }

  const job = jobRes.data?.data?.job;
  console.log(`   ✅ Job posted: "${job?.title}" (${job?.id})`);

  // 5. Student sees the job
  console.log('\n5. Student checking jobs page...');
  const studentLogin = await post('/auth/login', { email: 'videostudent@test.com', password: 'Student1234!' });
  const studentToken = studentLogin.data?.data?.accessToken ?? '';

  if (!studentToken) { console.log('   ❌ Student login failed'); process.exit(1); }

  const jobsRes = await get('/jobs', studentToken);
  const jobs = jobsRes.data?.data?.jobs ?? [];
  console.log(`   ✅ Student sees ${jobs.length} job(s)`);

  const ourJob = jobs.find((j: any) => j.id === job?.id);
  if (ourJob) {
    console.log(`   ✅ Found our job: "${ourJob.title}"`);
    console.log(`   Employer: ${ourJob.employer?.displayName ?? '⚠️ no employer data'}`);
    console.log(`   Skills: ${ourJob.skills?.join(', ')}`);
    console.log(`   Location: ${ourJob.location} | Salary: ${ourJob.salaryRange}`);
  } else {
    console.log(`   ⚠️  Job not in list (${jobs.length} total jobs shown)`);
  }

  // 6. Student applies
  console.log('\n6. Student applying...');
  const applyRes = await post(`/jobs/${job?.id}/apply`, {
    coverLetter: 'Hi, I completed the JavaScript course on this platform and I\'m excited to apply!',
  }, studentToken);
  console.log(`   ${applyRes.status === 201 ? '✅' : applyRes.status === 409 ? '✅ (already applied)' : '❌'} Apply status: ${applyRes.status}`);

  // 7. Student contacts employer via DM
  console.log('\n7. Student contacting employer...');
  const empId = ourJob?.employer?.id ?? employerId;
  if (empId) {
    const msgRes = await post('/messages', {
      recipientId: empId,
      content: 'Hi, I saw your job posting for Junior JavaScript Developer and I\'m very interested!',
    }, studentToken);
    console.log(`   ${msgRes.status === 201 || msgRes.status === 200 ? '✅' : '❌'} Message sent: ${msgRes.status}`);
    if (msgRes.status !== 201 && msgRes.status !== 200) {
      console.log(`   Response: ${JSON.stringify(msgRes.data)}`);
    }
  } else {
    console.log('   ⚠️  No employer ID available');
  }

  // Summary
  console.log('\n' + '─'.repeat(50));
  console.log('✅ TEST COMPLETE');
  console.log(`   Employer: employer@test.com / Employer1234!`);
  console.log(`   Student:  videostudent@test.com / Student1234!`);
  console.log(`   Jobs page: http://localhost:3000/jobs`);
  console.log(`   Job ID: ${job?.id}`);
  console.log('─'.repeat(50) + '\n');
}

main().catch(console.error);
