/** Matches text split over elements, such as a sentence around a bold amount. */
export function wholeText(text: string | RegExp) {
  const matches = (element: Element) => {
    const content = (element.textContent ?? '').replace(/\s+/g, ' ').trim();
    return typeof text === 'string' ? content === text : text.test(content);
  };
  return (_: string, element: Element | null) =>
    element !== null &&
    matches(element) &&
    ![...element.children].some(matches);
}
