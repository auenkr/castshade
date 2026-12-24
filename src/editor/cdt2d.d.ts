declare module "cdt2d" {
  export default function triangulate(
    vertices: number[][],
    segments: number[][],
    options: { exterior: boolean; delaunay?: boolean },
  ): [number, number, number][];
}
