/** One department of the election map, as `/api/carte` serves it. */
export interface MapDepartmentData {
  code: string;
  name: string;
  region: string;
  totalSeats: number;
  winningParty: {
    id: string;
    name: string;
    shortName: string;
    color: string | null;
    seats: number;
    politicalPosition: string | null;
  } | null;
  parties: {
    id: string;
    name: string;
    shortName: string;
    color: string | null;
    seats: number;
    totalVotes: number;
    politicalPosition: string | null;
  }[];
}
