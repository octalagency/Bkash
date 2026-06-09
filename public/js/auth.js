function getToken(role) {
  return localStorage.getItem(`${role}Token`);
}

function setToken(role, token) {
  localStorage.setItem(`${role}Token`, token);
}

function clearToken(role) {
  localStorage.removeItem(`${role}Token`);
}

function authHeaders(role) {
  const token = getToken(role);
  if (!token) throw new Error('লগইন করুন');
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

async function requireAuth(role, redirectUrl) {
  const token = getToken(role);
  if (!token) {
    location.href = redirectUrl;
    return null;
  }
  try {
    const res = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error('session expired');
    const user = await res.json();
    if (user.role !== role) throw new Error('wrong role');
    return user;
  } catch {
    clearToken(role);
    location.href = redirectUrl;
    return null;
  }
}

function logout(role, redirectUrl) {
  clearToken(role);
  location.href = redirectUrl;
}
