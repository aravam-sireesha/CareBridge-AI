# Authentication photography

The authentication screens always keep `../child-portrait.jpg` as the static primary
background. A translucent role-specific photograph is layered over it:

| Role | File |
|---|---|
| Donor | `donor.jpg` |
| Volunteer | `volunteer.jpg` |
| Admin | `admin.jpg` |
| Organization | `organization.jpg` |

Place role photographs in this directory using the exact filenames above.
Use original or properly licensed images and keep written consent for identifiable children.
Recommended: documentary-style landscape photos, at least 1400 × 1000 px. The UI applies a
deep teal overlay for text contrast. Until a role photo is added, the unchanged primary child
portrait remains visible; the interface does not load remote or invented images.
