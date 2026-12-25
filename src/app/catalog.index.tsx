import { createFileRoute } from "@tanstack/react-router";
import { Catalog } from "../site/Catalog";

export const Route = createFileRoute("/catalog/")({ component: Catalog });
