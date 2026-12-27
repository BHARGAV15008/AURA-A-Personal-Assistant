/**
 * AURA Load Test Script (k6)
 * Run: k6 run scripts/load-test.js
 *
 * Scenarios:
 * - 100 concurrent users
 * - Mixed chat/voice/tools
 * - 30 minute duration
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Rate, Trend, Counter } from 'k6/metrics';
import { SharedArray } from 'k6/data';

// Custom metrics
const voiceLatency = new Trend('voice_latency');
const toolLatency = new Trend('tool_latency');
const chatLatency = new Trend('chat_latency');
const errorRate = new Rate('errors');
const requestsTotal = new Counter('requests_total');

// Test configuration
export const options = {
  stages: [
    { duration: '2m', target: 10 },   // Ramp up
    { duration: '5m', target: 50 },   // Ramp up
    { duration: '10m', target: 100 }, // Sustained load
    { duration: '10m', target: 100 }, // Sustained load
    { duration: '3m', target: 0 },    // Ramp down
  ],
  thresholds: {
    'voice_latency': ['p(50)<1200', 'p(95)<2500'],  // Voice latency budgets
    'tool_latency': ['p(95)<5000'],
    'chat_latency': ['p(95)<3000'],
    'errors': ['rate<0.01'],  // <1% error rate
    'http_req_duration': ['p(95)<3000'],
  },
};

// Test users (pre-created). Credentials come from the environment; never bake
// passwords into the script. Configure with:
//   LOAD_TEST_PASSWORD=... k6 run scripts/load-test.js
const LOAD_TEST_PASSWORD = __ENV.LOAD_TEST_PASSWORD;
if (!LOAD_TEST_PASSWORD) {
  throw new Error('Set LOAD_TEST_PASSWORD to the password for the pre-created load-test users.');
}
const EMAIL_PREFIX = __ENV.LOAD_TEST_EMAIL_PREFIX || 'loadtest';
const USERS = new SharedArray('users', function () {
  return Array.from({ length: 100 }, (_, i) => ({
    email: `${EMAIL_PREFIX}${i}@aura.local`,
    password: LOAD_TEST_PASSWORD,
    token: '',
  }));
});

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

function getAuthHeaders(user) {
  return {
    'Authorization': `Bearer ${user.token}`,
    'Content-Type': 'application/json',
  };
}

export function setup() {
  // Login all users and store tokens
  for (const user of USERS) {
    const res = http.post(`${BASE_URL}/api/auth/signin`, JSON.stringify({
      email: user.email,
      password: user.password,
    }), { headers: { 'Content-Type': 'application/json' } });

    if (res.status === 200) {
      const data = res.json();
      user.token = data.accessToken;
    } else {
      console.log(`Failed to login ${user.email}: ${res.status}`);
    }
  }
  return { users: USERS };
}

export default function (data) {
  const user = data.users[__VU % data.users.length];
  if (!user.token) return;

  const headers = getAuthHeaders(user);

  // Scenario weights
  const scenario = Math.random();

  if (scenario < 0.4) {
    // 40% - Chat with tools
    chatWithTools(user, headers);
  } else if (scenario < 0.7) {
    // 30% - Voice flow (simulated)
    voiceFlow(user, headers);
  } else if (scenario < 0.9) {
    // 20% - Tool execution
    toolExecution(user, headers);
  } else {
    // 10% - Memory/KB operations
    memoryKbOps(user, headers);
  }

  sleep(Math.random() * 2 + 1); // 1-3s think time
}

function chatWithTools(user, headers) {
  group('Chat with Tools', () => {
    const messages = [
      'What time is it?',
      'Calculate 15 * 4 + 2',
      'Remember that I prefer tea over coffee',
      'Turn on the bedroom fan',
      'Remind me in 10m to stretch',
      'What do you remember about me?',
    ];

    const message = messages[Math.floor(Math.random() * messages.length)];

    const start = Date.now();
    const res = http.post(`${BASE_URL}/api/chat`, JSON.stringify({
      message,
      sessionId: `loadtest-${user.email}`,
      settings: { llmProvider: 'local' },
    }), { headers });

    const latency = Date.now() - start;
    chatLatency.add(latency);
    requestsTotal.add(1);

    check(res, {
      'chat status 200': (r) => r.status === 200,
      'chat has response': (r) => r.body && r.body.length > 0,
    }) || errorRate.add(1);
  });
}

function voiceFlow(user, headers) {
  group('Voice Flow', () => {
    // Simulate voice session creation
    const sessionRes = http.post(`${BASE_URL}/api/voice/session`, {}, { headers });
    check(sessionRes, { 'voice session 200': (r) => r.status === 200 }) || errorRate.add(1);

    // Simulate TTS
    const ttsRes = http.post(`${BASE_URL}/api/tts`, JSON.stringify({
      text: 'This is a test voice response from AURA.',
    }), { headers });

    const latency = Date.now();
    voiceLatency.add(latency);
    requestsTotal.add(1);

    check(ttsRes, {
      'tts status 200': (r) => r.status === 200,
      'tts returns audio': (r) => r.headers['Content-Type']?.includes('audio'),
    }) || errorRate.add(1);
  });
}

function toolExecution(user, headers) {
  group('Tool Execution', () => {
    const tools = [
      { name: 'get_time', args: {} },
      { name: 'calculator', args: { expression: '42 * 7' } },
      { name: 'smart_home_control', args: { deviceId: 'bedroom-fan', action: 'toggle' } },
      { name: 'recall_memory', args: { query: '' } },
    ];

    const tool = tools[Math.floor(Math.random() * tools.length)];

    const start = Date.now();
    const res = http.post(`${BASE_URL}/api/tools/run`, JSON.stringify({
      tool: tool.name,
      args: tool.args,
      sessionId: `loadtest-${user.email}`,
    }), { headers });

    const latency = Date.now() - start;
    toolLatency.add(latency);
    requestsTotal.add(1);

    check(res, {
      'tool status 200': (r) => r.status === 200,
      'tool returns ok': (r) => r.json().ok === true,
    }) || errorRate.add(1);
  });
}

function memoryKbOps(user, headers) {
  group('Memory/KB Operations', () => {
    // List memories
    let res = http.get(`${BASE_URL}/api/memories`, { headers });
    check(res, { 'memories list 200': (r) => r.status === 200 }) || errorRate.add(1);
    requestsTotal.add(1);

    // Search KB
    res = http.post(`${BASE_URL}/api/kb/search`, JSON.stringify({
      query: 'test query',
      topK: 4,
    }), { headers });
    check(res, { 'kb search 200': (r) => r.status === 200 }) || errorRate.add(1);
    requestsTotal.add(1);

    // List devices
    res = http.get(`${BASE_URL}/api/devices`, { headers });
    check(res, { 'devices list 200': (r) => r.status === 200 }) || errorRate.add(1);
    requestsTotal.add(1);
  });
}

export function teardown(data) {
  // Logout all users
  for (const user of data.users) {
    if (user.token) {
      http.post(`${BASE_URL}/api/auth/signout`, {}, {
        headers: { 'Authorization': `Bearer ${user.token}` },
      });
    }
  }
}