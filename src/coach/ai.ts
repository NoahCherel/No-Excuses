/**
 * Adaptateur IA du coach. En premier passage, aucun : le fil tourne sur les répliques de secours
 * (coach/replies.ts), sans différence visible. Un adaptateur réel implémente cette interface côté serveur,
 * sans jamais exposer de clé dans l'interface, et reçoit les réglages (personnalité, ton) et les chiffres réels.
 */
export interface AiCoach {
  reply(input: { message: string; context: string }): Promise<string>;
}

export const aiCoach: AiCoach | null = null;
