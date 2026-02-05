export type XPost = {
  id: string;
  text: string;
  url: string;
  author: string;
};

export async function searchX(): Promise<XPost[]> {
  return [];
}
