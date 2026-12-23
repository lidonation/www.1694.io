export interface ClusterPinStatus {
  peer_map: Record<string, { status: string }>;
}
