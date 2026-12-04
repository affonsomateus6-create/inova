// Chave PÚBLICA da AbacatePay usada na assinatura HMAC dos webhooks (a mesma para todas as contas; está na documentação oficial:
// https://docs.abacatepay.com/pages/notificacoes/seguranca). NÃO é segredo: quem prova a origem do aviso é o secret do webhook (ABACATEPAY_WEBHOOK_SECRET).
// Se a AbacatePay trocar a chave, defina o secret ABACATEPAY_PUBLIC_KEY na função (ele tem prioridade sobre esta constante).
export const CHAVE_PUBLICA_ABACATEPAY =
  't9dXRhHHo3yDEj5pVDYz0frf7q6bMKyMRmxxCPIPp3RCplBfXRxqlC6ZpiWmOqj4L63qEaeUOtrCI8P0VMUgo6iIga2ri9ogaHFs0WIIywSMg0q7RmBfybe1E5XJcfC4IW3alNqym0tXoAKkzvfEjZxV6bE0oG2zJrNNYmUCKZyV0KZ3JS8Votf9EAWWYdiDkMkpbMdPggfh1EqHlVkMiTady6jOR3hyzGEHrIz2Ret0xHKMbiqkr9HS1JhNHDX9';
