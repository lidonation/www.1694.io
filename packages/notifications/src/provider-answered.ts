/**
 * Throws when a server error stands in for the provider's answer: the message was not
 * refused, the provider was out of reach. The error carries nothing from the response.
 */
export function providerAnswered(response: Response): Response {
  if (response.status >= 500) throw new Error('Provider unavailable');
  return response;
}
