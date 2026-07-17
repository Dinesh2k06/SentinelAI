import axios from "axios";

const API_BASE_URL = "http://localhost:8000";

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

// Interceptor to inject the JWT Access Token on every request
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("sentinel_access_token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Interceptor to catch 401 errors, attempt Token Refresh, or flag Session Timeout
let isRefreshing = false;
let failedQueue: any[] = [];

const processQueue = (error: any, token: string | null = null) => {
  failedQueue.forEach((prom) => {
    if (token) {
      prom.resolve(token);
    } else {
      prom.reject(error);
    }
  });
  failedQueue = [];
};

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // Guard against infinite refresh loops on the auth endpoints themselves
    if (originalRequest.url?.includes("/api/auth/login") || originalRequest.url?.includes("/api/auth/refresh")) {
      return Promise.reject(error);
    }

    if (error.response?.status === 401 && !originalRequest._retry) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest.headers.Authorization = `Bearer ${token}`;
            return api(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      const refreshToken = localStorage.getItem("sentinel_refresh_token");
      if (!refreshToken) {
        isRefreshing = false;
        // Broadcast custom session timeout event to React Context
        window.dispatchEvent(new Event("sentinel-session-timeout"));
        return Promise.reject(error);
      }

      try {
        // Call refresh endpoint directly using raw axios to bypass interceptors
        const response = await axios.post(`${API_BASE_URL}/api/auth/refresh`, {
          refresh_token: refreshToken,
        });

        const { access_token } = response.data;
        localStorage.setItem("sentinel_access_token", access_token);
        
        api.defaults.headers.common["Authorization"] = `Bearer ${access_token}`;
        originalRequest.headers.Authorization = `Bearer ${access_token}`;

        processQueue(null, access_token);
        isRefreshing = false;
        
        return api(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        isRefreshing = false;
        
        // Refresh token failed -> clean up credentials & notify timeout
        localStorage.removeItem("sentinel_access_token");
        localStorage.removeItem("sentinel_refresh_token");
        window.dispatchEvent(new Event("sentinel-session-timeout"));
        
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);
