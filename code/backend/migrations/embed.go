// Package migrations holds the schema as timestamped SQL pairs and embeds them
// into the binary: the runtime creates an empty database and the server
// applies these on boot (internal/migrate). The directive sits here because an
// embed pattern is resolved relative to the file that declares it.
package migrations

import "embed"

// FS holds every file of this directory; internal/migrate reads the *.up.sql.
//
//go:embed *
var FS embed.FS
