import http from "k6/http";
import { check, sleep } from "k6";

/**
 * RYVV Lagos Launch Readiness Load Test
 * Run: k6 run -e BASE_URL=https://api.ryvv.net infra/load-tests/dispatch-k6.js
 */
export const options = {
  stages: [
    { duration: "20s", target: 25 },
    { duration: "40s", target: 100 },
    { duration: "20s", target: 0 }
  ],
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<350"]
  }
};

const BASE_URL = __ENV.BASE_URL || "http://localhost:4000";

export default function () {
  const health = http.get(`${BASE_URL}/health`);
  check(health, { "health 200": (r) => r.status === 200 });

  const zone = http.get(`${BASE_URL}/v1/zones/resolve?lat=6.4478&lng=3.4723`);
  check(zone, { "lagos zone resolved": (r) => r.status === 200 });

  const est = http.post(
    `${BASE_URL}/v1/trips/estimate`,
    JSON.stringify({
      pickup: { lat: 6.4478, lng: 3.4723 },
      dropoff: { lat: 6.4281, lng: 3.4219 }
    }),
    { headers: { "Content-Type": "application/json" } }
  );
  check(est, { "estimate 200": (r) => r.status === 200 });

  sleep(0.5);
}
