# Antigravity Skill: react-secure-auth

```yaml
name: react-secure-auth
description: "Aplica práticas avançadas de segurança na implementação de autenticação, login e consumo de APIs em aplicações React."
rules:
  - "Nunca armazenar JWTs ou tokens de acesso sensíveis no localStorage devido ao risco de ataques XSS."
  - "Armazenar o Access Token exclusivamente na memória da aplicação (React Context/State) com tempo de vida curto (ex: 15 min)."
  - "Armazenar o Refresh Token em cookies HttpOnly, Secure e SameSite=Lax/Strict."
  - "Sanitizar HTML e validar URLs para evitar injeção de scripts (XSS)."
  - "Exigir proteção CSRF (tokens anti-CSRF e SameSite) para todas as requisições de alteração de estado (POST, PUT, DELETE)."
  - "Validar papéis e permissões sempre no servidor; a verificação no cliente serve apenas para adaptação da interface."
```

## 1. Diretrizes Principais de Arquitetura de Segurança

1. **Gestão Híbrida de Tokens (Access & Refresh Tokens)**:
   - **Access Token**: Gerado pelo servidor, armazenado em memória pelo React Context. Expira em curto período (ex: 15 minutos).
   - **Refresh Token**: Enviado pelo servidor como Cookie HttpOnly, Secure e SameSite=Lax. Inacessível via JavaScript (`document.cookie`), protegendo o token contra roubo por scripts maliciosos.

2. **Prevenção contra Cross-Site Scripting (XSS)**:
   - O JSX do React realiza o escape automático de dados.
   - Proibido usar `dangerouslySetInnerHTML` sem sanitização prévia com a biblioteca DOMPurify.
   - Validar o protocolo de links externos para evitar injeção via `javascript:`.

3. **Proteção contra Cross-Site Request Forgery (CSRF)**:
   - Acompanhada de cookies SameSite, a aplicação deve buscar um CSRF Token no carregamento/login e enviá-lo através do cabeçalho customizado `X-CSRF-Token` em chamadas modificadoras (POST, PUT, DELETE).

---

## 2. Padrões de Código da Skill

### A. Gerenciador de Autenticação (`AuthContext.jsx`)
```jsx
import React, { createContext, useContext, useState, useCallback } from 'react';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [accessToken, setAccessToken] = useState(null);
  const [user, setUser] = useState(null);

  const refreshSession = useCallback(async () => {
    try {
      const response = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include',
      });

      if (!response.ok) throw new Error('Sessão expirada');

      const data = await response.json();
      setAccessToken(data.accessToken);
      setUser(data.user);
      return data.accessToken;
    } catch (error) {
      setAccessToken(null);
      setUser(null);
      return null;
    }
  }, []);

  const login = async (credentials) => {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(credentials),
    });

    if (!response.ok) throw new Error('Falha na autenticação');

    const data = await response.json();
    setAccessToken(data.accessToken);
    setUser(data.user);
  };

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    setAccessToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, accessToken, login, logout, refreshSession }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
```

### B. Cliente HTTP Seguro com Interceptor Axios (`apiClient.js`)
```javascript
import axios from 'axios';

export const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
});

let csrfToken = null;

export const setCsrfToken = (token) => { csrfToken = token; };

api.interceptors.request.use((config) => {
  if (csrfToken && ['post', 'put', 'delete', 'patch'].includes(config.method)) {
    config.headers['X-CSRF-Token'] = csrfToken;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;
      try {
        const res = await axios.post('/api/auth/refresh', {}, { withCredentials: true });
        const newAccessToken = res.data.accessToken;
        
        originalRequest.headers['Authorization'] = `Bearer ${newAccessToken}`;
        return api(originalRequest);
      } catch (refreshError) {
        window.location.href = '/login';
        return Promise.reject(refreshError);
      }
    }
    return Promise.reject(error);
  }
);
```

### C. Proteção Declarativa de Rotas (`ProtectedRoute.jsx`)
```jsx
import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from './AuthContext';

export const ProtectedRoute = () => {
  const { user } = useAuth();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
};
```

### D. Sanitização de Conteúdo e Links contra XSS (`securityUtils.js`)
```javascript
import DOMPurify from 'dompurify';

export const sanitizeHTML = (content) => {
  return DOMPurify.sanitize(content, {
    ALLOWED_TAGS: ['b', 'i', 'em', 'strong', 'a', 'p', 'ul', 'ol', 'li'],
    ALLOWED_ATTR: ['href', 'target', 'rel'],
  });
};

export const sanitizeUrl = (url) => {
  try {
    const parsed = new URL(url, window.location.origin);
    if (['http:', 'https:', 'mailto:'].includes(parsed.protocol)) {
      return url;
    }
    return '#';
  } catch {
    return '#';
  }
};
```

## 3. Checklist de Validação da Skill

- [ ] **Armazenamento**: O Access Token está somente em memória e o Refresh Token em Cookie HttpOnly/SameSite?
- [ ] **Configuração CORS/Axios**: O cliente usa `withCredentials: true` e a origem permitida no backend está configurada explicitamente (sem utilizar `*`)?
- [ ] **Higienização de Entradas/Saídas**: HTML dinâmico passa pelo `DOMPurify` e URLs externas são validadas?
- [ ] **Headers de Segurança**: A aplicação conta com política Content Security Policy (CSP), HSTS e `X-Frame-Options`?
- [ ] **Dependências**: Foi realizada a verificação de vulnerabilidades com `npm audit` ou ferramenta SCA?
