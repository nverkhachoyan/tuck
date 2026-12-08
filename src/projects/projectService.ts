import { makePreview } from "../photos/photoImport";
import { createOpenProjects } from "./openProjects";
import { createProjectLibrary } from "./projectLibrary";
import storage from "./projectStorage";

const { coordination, ...openProjects } = createOpenProjects(
	storage,
	makePreview,
);
const library = createProjectLibrary(storage, coordination);

export const projects = {
	...openProjects,
	...library,
};
