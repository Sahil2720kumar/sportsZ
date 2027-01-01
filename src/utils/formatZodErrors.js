export function formatZodErrors(error) {
  return error.issues.map((issue) => {
    const field = issue.path.length ? issue.path.join(".") : "input";

    let message = issue.message;

    switch (issue.code) {
      case "invalid_type": {
        if (issue.input === undefined) {
          message = `${field} is required`;
        } else if (
          typeof issue.input === "number" &&
          Number.isNaN(issue.input)
        ) {
          message = `${field} must be a valid number`;
        } else {
          message = `${field} has an invalid data type`;
        }
        break;
      }

      case "too_small":
        message = `${field} is below the minimum allowed value`;
        break;

      case "too_big":
        message = `${field} exceeds the maximum allowed value`;
        break;

      case "invalid_format":
        message = `${field} has an invalid format`;
        break;

      case "unrecognized_keys":
        message = `Unknown fields: ${issue.keys.join(", ")}`;
        break;

      default:
        message = issue.message;
    }

    return {
      field,
      code: issue.code,
      message,
    };
  });
}
