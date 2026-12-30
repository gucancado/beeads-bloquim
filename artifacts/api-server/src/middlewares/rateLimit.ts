import rateLimit from "express-rate-limit";
import type { AuthRequest } from "./auth";

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    error: "Too Many Requests",
    message: "Muitas tentativas de login. Tente novamente em alguns minutos.",
  },
});

export const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 3,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    error: "Too Many Requests",
    message: "Muitas tentativas de cadastro. Tente novamente em uma hora.",
  },
});

/**
 * Troca de senha: 5 tentativas com a senha atual errada (403) por usuário a
 * cada 15 minutos. Roda DEPOIS do `requireAuth` — a chave é o usuário, não o
 * IP, para o bloqueio seguir a conta e não derrubar quem divide a mesma rede.
 * Só o 403 conta: troca feita e erro de validação não gastam tentativa.
 */
export const passwordChangeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: (req) => `password-change:${(req as AuthRequest).user!.userId}`,
  skipSuccessfulRequests: true,
  requestWasSuccessful: (_req, res) => res.statusCode !== 403 && res.statusCode !== 429,
  message: {
    error: "Too Many Requests",
    message: "Muitas tentativas de troca de senha. Tente novamente em alguns minutos.",
  },
});
